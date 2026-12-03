import type { Language } from '../../types/legal';
import {
  JOURNEY_ACTIVITY_TYPES,
  JOURNEY_PERSON_RELATIONS,
  JOURNEY_PLACE_TYPES,
  JOURNEY_PRIORITIES,
  JOURNEY_REMINDER_OFFSETS,
  JOURNEY_STATUSES,
  JOURNEY_VISIT_OUTCOMES,
  type CreateJourneyActivityInput,
  type CreateJourneyPersonInput,
  type CreateJourneyPlaceInput,
  type CreateJourneyVisitInput,
  type JourneyActivity,
  type JourneyDashboardCounts,
  type JourneyDateGroup,
  type JourneyFilters,
  type JourneyPerson,
  type JourneyPersonFilters,
  type JourneyPlace,
  type JourneyPlaceFilters,
  type JourneyTimelineSections,
  type JourneyVisit,
  type JourneyVisitFilters,
  type JourneyVisitMonthGroup,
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
    reminderOffset?: string;
    description?: string;
  };
  normalized?: {
    title: string;
    description: string;
    type: CreateJourneyActivityInput['type'];
    isGoal: boolean;
    date: string;
    time?: string;
    reminderOffset?: CreateJourneyActivityInput['reminderOffset'];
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

  const rawReminder =
    typeof input.reminderOffset === 'string'
      ? input.reminderOffset.trim()
      : '';
  let validReminderOffset: CreateJourneyActivityInput['reminderOffset'];
  if (rawReminder) {
    if (
      JOURNEY_REMINDER_OFFSETS.includes(
        rawReminder as NonNullable<CreateJourneyActivityInput['reminderOffset']>
      )
    ) {
      validReminderOffset =
        rawReminder as NonNullable<CreateJourneyActivityInput['reminderOffset']>;
    } else {
      errors.reminderOffset =
        lang === 'bn'
          ? 'সঠিক রিমাইন্ডার সময় নির্বাচন করুন।'
          : 'Select a valid reminder option.';
    }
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
      ...(validReminderOffset ? { reminderOffset: validReminderOffset } : {}),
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

// =============================================================================
// Phase 2: Places + Visit History Pure Logic
// =============================================================================

export const PLACE_NAME_MAX_LENGTH = 200;
export const PLACE_ADDRESS_MAX_LENGTH = 400;
export const PLACE_INSTRUCTIONS_MAX_LENGTH = 2000;
export const PLACE_NOTES_MAX_LENGTH = 2000;

export const VISIT_PLACE_NAME_MAX_LENGTH = 200;
export const VISIT_PERSON_NAME_MAX_LENGTH = 200;
export const VISIT_PERSON_ROLE_MAX_LENGTH = 200;
export const VISIT_DISCUSSION_MAX_LENGTH = 3000;
export const VISIT_NEXT_ACTION_MAX_LENGTH = 1000;
export const VISIT_DOC_LIST_MAX_ITEMS = 20;
export const VISIT_DOC_ITEM_MAX_LENGTH = 200;

const PLACE_DATE_TIME_ID_REGEX = /^[a-zA-Z0-9_\-]{1,128}$/;

export function sanitizeOptionalText(
  val: unknown,
  maxLen: number
): string | undefined {
  if (typeof val !== 'string') return undefined;
  const cleaned = val.trim();
  return cleaned ? cleaned.slice(0, maxLen) : undefined;
}

export function sanitizeDocumentList(items: unknown): string[] {
  if (!Array.isArray(items)) return [];
  const cleaned: string[] = [];
  for (const raw of items) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim().slice(0, VISIT_DOC_ITEM_MAX_LENGTH);
    if (!trimmed) continue;
    cleaned.push(trimmed);
    if (cleaned.length >= VISIT_DOC_LIST_MAX_ITEMS) break;
  }
  return cleaned;
}

export interface PlaceValidationResult {
  valid: boolean;
  errors: {
    name?: string;
    type?: string;
  };
  normalized?: {
    name: string;
    type: CreateJourneyPlaceInput['type'];
    address?: string;
    instructions?: string;
    notes?: string;
  };
}

export function validatePlaceInput(
  input: CreateJourneyPlaceInput,
  lang: Language = 'en'
): PlaceValidationResult {
  const errors: PlaceValidationResult['errors'] = {};
  const name = typeof input.name === 'string' ? input.name.trim() : '';

  if (!name) {
    errors.name =
      lang === 'bn'
        ? 'স্থানের নাম অবশ্যই লিখতে হবে।'
        : 'Place name is required.';
  } else if (name.length > PLACE_NAME_MAX_LENGTH) {
    errors.name =
      lang === 'bn'
        ? `স্থানের নাম ${PLACE_NAME_MAX_LENGTH} অক্ষরের মধ্যে হতে হবে।`
        : `Place name must be ${PLACE_NAME_MAX_LENGTH} characters or fewer.`;
  }

  if (!JOURNEY_PLACE_TYPES.includes(input.type)) {
    errors.type =
      lang === 'bn'
        ? 'সঠিক স্থানের ধরন নির্বাচন করুন।'
        : 'Select a valid place type.';
  }

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors };
  }

  const address = sanitizeOptionalText(input.address, PLACE_ADDRESS_MAX_LENGTH);
  const instructions = sanitizeOptionalText(
    input.instructions,
    PLACE_INSTRUCTIONS_MAX_LENGTH
  );
  const notes = sanitizeOptionalText(input.notes, PLACE_NOTES_MAX_LENGTH);

  return {
    valid: true,
    errors: {},
    normalized: {
      name: name.slice(0, PLACE_NAME_MAX_LENGTH),
      type: input.type,
      ...(address ? { address } : {}),
      ...(instructions ? { instructions } : {}),
      ...(notes ? { notes } : {}),
    },
  };
}

export interface VisitValidationResult {
  valid: boolean;
  errors: {
    placeName?: string;
    visitDate?: string;
    visitTime?: string;
    outcome?: string;
  };
  normalized?: {
    placeId?: string;
    placeName: string;
    activityId?: string;
    visitDate: string;
    visitTime?: string;
    personId?: string;
    personMet?: string;
    personRole?: string;
    purpose?: string;
    discussion?: string;
    documentsSubmitted: string[];
    documentsReceived: string[];
    nextAction?: string;
    outcome: CreateJourneyVisitInput['outcome'];
  };
}

export function validateVisitInput(
  input: CreateJourneyVisitInput,
  lang: Language = 'en'
): VisitValidationResult {
  const errors: VisitValidationResult['errors'] = {};

  const placeName =
    typeof input.placeName === 'string' ? input.placeName.trim() : '';
  if (!placeName) {
    errors.placeName =
      lang === 'bn'
        ? 'স্থানের নাম অবশ্যই লিখতে হবে।'
        : 'Place name is required.';
  } else if (placeName.length > VISIT_PLACE_NAME_MAX_LENGTH) {
    errors.placeName =
      lang === 'bn'
        ? `স্থানের নাম ${VISIT_PLACE_NAME_MAX_LENGTH} অক্ষরের মধ্যে হতে হবে।`
        : `Place name must be ${VISIT_PLACE_NAME_MAX_LENGTH} characters or fewer.`;
  }

  const visitDate =
    typeof input.visitDate === 'string' ? input.visitDate.trim() : '';
  if (!visitDate) {
    errors.visitDate =
      lang === 'bn'
        ? 'পরিদর্শনের তারিখ অবশ্যই দিতে হবে।'
        : 'Visit date is required.';
  } else if (!isValidIsoDateString(visitDate)) {
    errors.visitDate =
      lang === 'bn'
        ? 'সঠিক তারিখ (YYYY-MM-DD) দিন।'
        : 'Enter a valid visit date in YYYY-MM-DD format.';
  }

  const visitTime =
    typeof input.visitTime === 'string' ? input.visitTime.trim() : '';
  if (visitTime && !TIME_REGEX.test(visitTime)) {
    errors.visitTime =
      lang === 'bn'
        ? 'সময় HH:mm ফরম্যাটে হতে হবে।'
        : 'Time must be in HH:mm format.';
  }

  if (!JOURNEY_VISIT_OUTCOMES.includes(input.outcome)) {
    errors.outcome =
      lang === 'bn'
        ? 'সঠিক ফলাফল নির্বাচন করুন।'
        : 'Select a valid outcome.';
  }

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors };
  }

  const rawPlaceId =
    typeof input.placeId === 'string' ? input.placeId.trim() : '';
  const placeId =
    rawPlaceId && PLACE_DATE_TIME_ID_REGEX.test(rawPlaceId)
      ? rawPlaceId
      : undefined;

  const rawActivityId =
    typeof input.activityId === 'string' ? input.activityId.trim() : '';
  const activityId =
    rawActivityId && PLACE_DATE_TIME_ID_REGEX.test(rawActivityId)
      ? rawActivityId
      : undefined;

  const rawPersonId =
    typeof input.personId === 'string' ? input.personId.trim() : '';
  const personId =
    rawPersonId && PLACE_DATE_TIME_ID_REGEX.test(rawPersonId)
      ? rawPersonId
      : undefined;

  const personMet = sanitizeOptionalText(
    input.personMet,
    VISIT_PERSON_NAME_MAX_LENGTH
  );
  const personRole = sanitizeOptionalText(
    input.personRole,
    VISIT_PERSON_ROLE_MAX_LENGTH
  );
  const purpose = sanitizeOptionalText(input.purpose, VISIT_PURPOSE_MAX_LENGTH);
  const discussion = sanitizeOptionalText(
    input.discussion,
    VISIT_DISCUSSION_MAX_LENGTH
  );
  const nextAction = sanitizeOptionalText(
    input.nextAction,
    VISIT_NEXT_ACTION_MAX_LENGTH
  );

  return {
    valid: true,
    errors: {},
    normalized: {
      ...(placeId ? { placeId } : {}),
      placeName: placeName.slice(0, VISIT_PLACE_NAME_MAX_LENGTH),
      ...(activityId ? { activityId } : {}),
      visitDate,
      ...(visitTime ? { visitTime } : {}),
      ...(personId ? { personId } : {}),
      ...(personMet ? { personMet } : {}),
      ...(personRole ? { personRole } : {}),
      ...(purpose ? { purpose } : {}),
      ...(discussion ? { discussion } : {}),
      documentsSubmitted: sanitizeDocumentList(input.documentsSubmitted),
      documentsReceived: sanitizeDocumentList(input.documentsReceived),
      ...(nextAction ? { nextAction } : {}),
      outcome: input.outcome,
    },
  };
}

export function filterPlaces(
  places: ReadonlyArray<JourneyPlace>,
  filters: JourneyPlaceFilters
): JourneyPlace[] {
  const q = filters.searchQuery.trim().toLowerCase();
  return places
    .filter((place) => {
      if (filters.type !== 'all' && place.type !== filters.type) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        place.name,
        place.address ?? '',
        place.instructions ?? '',
        place.notes ?? '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function filterVisits(
  visits: ReadonlyArray<JourneyVisit>,
  filters: JourneyVisitFilters
): JourneyVisit[] {
  const q = filters.searchQuery.trim().toLowerCase();

  return visits.filter((visit) => {
    if (filters.outcome !== 'all' && visit.outcome !== filters.outcome) {
      return false;
    }

    if (filters.placeFilter && filters.placeFilter !== 'all') {
      if (filters.placeFilter.startsWith('id:')) {
        const targetId = filters.placeFilter.slice(3);
        if (visit.placeId !== targetId) return false;
      } else if (filters.placeFilter.startsWith('name:')) {
        const targetName = filters.placeFilter.slice(5).trim().toLowerCase();
        if (visit.placeName.trim().toLowerCase() !== targetName) return false;
      }
    }

    if (filters.dateFrom && visit.visitDate < filters.dateFrom) {
      return false;
    }
    if (filters.dateTo && visit.visitDate > filters.dateTo) {
      return false;
    }

    if (q) {
      const haystack = [
        visit.placeName,
        visit.personMet ?? '',
        visit.personRole ?? '',
        visit.purpose ?? '',
        visit.discussion ?? '',
        visit.nextAction ?? '',
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }

    return true;
  });
}

function compareVisitsReverseChronological(
  a: JourneyVisit,
  b: JourneyVisit
): number {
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

export function groupVisitsByMonth(
  visits: ReadonlyArray<JourneyVisit>
): JourneyVisitMonthGroup[] {
  const sorted = [...visits].sort(compareVisitsReverseChronological);
  const groups: JourneyVisitMonthGroup[] = [];

  for (const visit of sorted) {
    const monthKey =
      visit.visitDate && visit.visitDate.length >= 7
        ? visit.visitDate.slice(0, 7)
        : 'unknown';
    const last = groups[groups.length - 1];
    if (last && last.monthKey === monthKey) {
      last.visits.push(visit);
    } else {
      groups.push({ monthKey, visits: [visit] });
    }
  }

  return groups;
}

export function formatMonthYearLabel(
  monthKey: string,
  lang: Language
): string {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) return monthKey;
  const [yStr, mStr] = monthKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const dt = new Date(Date.UTC(y, m - 1, 1));
  try {
    return new Intl.DateTimeFormat(lang === 'bn' ? 'bn-BD' : 'en-GB', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(dt);
  } catch {
    return monthKey;
  }
}

export function getVisitsForPlace(
  visits: ReadonlyArray<JourneyVisit>,
  place: Pick<JourneyPlace, 'id' | 'name'>
): JourneyVisit[] {
  const normalizedName = place.name.trim().toLowerCase();
  return [...visits]
    .filter((v) => {
      if (v.placeId) {
        return v.placeId === place.id;
      }
      return v.placeName.trim().toLowerCase() === normalizedName;
    })
    .sort(compareVisitsReverseChronological);
}

export function buildPrefillActivityFromVisit(
  visit: Pick<JourneyVisit, 'placeName' | 'nextAction' | 'visitDate'>,
  todayDate: string = getLocalTodayDateString()
): CreateJourneyActivityInput {
  const action = (visit.nextAction ?? '').trim();
  const title = action.slice(0, TITLE_MAX_LENGTH) || `Follow-up: ${visit.placeName}`.slice(0, TITLE_MAX_LENGTH);
  const defaultDate =
    visit.visitDate && visit.visitDate > todayDate ? visit.visitDate : todayDate;

  return {
    title,
    type: 'follow_up',
    isGoal: false,
    date: defaultDate,
    locationName: visit.placeName,
    visitPurpose: action.slice(0, VISIT_PURPOSE_MAX_LENGTH),
    description: action,
    priority: 'medium',
    status: 'planned',
  };
}

// =============================================================================
// Phase 3: People (Contacts) + Meeting History Pure Logic
// =============================================================================

export const PERSON_NAME_MAX_LENGTH = 200;
export const PERSON_ROLE_MAX_LENGTH = 200;
export const PERSON_PLACE_NAME_MAX_LENGTH = 200;
export const PERSON_PHONE_MAX_LENGTH = 40;
export const PERSON_EMAIL_MAX_LENGTH = 200;
export const PERSON_NOTES_MAX_LENGTH = 2000;

const EMAIL_FORMAT_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface PersonValidationResult {
  valid: boolean;
  errors: {
    name?: string;
    relation?: string;
    email?: string;
  };
  normalized?: {
    name: string;
    role?: string;
    relation: CreateJourneyPersonInput['relation'];
    placeId?: string;
    placeName?: string;
    phone?: string;
    email?: string;
    notes?: string;
  };
}

export function validatePersonInput(
  input: CreateJourneyPersonInput,
  lang: Language = 'en'
): PersonValidationResult {
  const errors: PersonValidationResult['errors'] = {};

  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (!name) {
    errors.name =
      lang === 'bn'
        ? 'ব্যক্তির নাম অবশ্যই লিখতে হবে।'
        : 'Person name is required.';
  } else if (name.length > PERSON_NAME_MAX_LENGTH) {
    errors.name =
      lang === 'bn'
        ? `নাম ${PERSON_NAME_MAX_LENGTH} অক্ষরের মধ্যে হতে হবে।`
        : `Name must be ${PERSON_NAME_MAX_LENGTH} characters or fewer.`;
  }

  if (!JOURNEY_PERSON_RELATIONS.includes(input.relation)) {
    errors.relation =
      lang === 'bn'
        ? 'সঠিক সম্পর্ক / শ্রেণি নির্বাচন করুন।'
        : 'Select a valid relation category.';
  }

  const rawEmail = typeof input.email === 'string' ? input.email.trim() : '';
  if (rawEmail) {
    if (rawEmail.length > PERSON_EMAIL_MAX_LENGTH) {
      errors.email =
        lang === 'bn'
          ? `ইমেইল ${PERSON_EMAIL_MAX_LENGTH} অক্ষরের মধ্যে হতে হবে।`
          : `Email must be ${PERSON_EMAIL_MAX_LENGTH} characters or fewer.`;
    } else if (!EMAIL_FORMAT_REGEX.test(rawEmail)) {
      errors.email =
        lang === 'bn'
          ? 'সঠিক ইমেইল ঠিকানা লিখুন।'
          : 'Enter a valid email address.';
    }
  }

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors };
  }

  const rawPlaceId =
    typeof input.placeId === 'string' ? input.placeId.trim() : '';
  const placeId =
    rawPlaceId && PLACE_DATE_TIME_ID_REGEX.test(rawPlaceId)
      ? rawPlaceId
      : undefined;

  const role = sanitizeOptionalText(input.role, PERSON_ROLE_MAX_LENGTH);
  const placeName = sanitizeOptionalText(
    input.placeName,
    PERSON_PLACE_NAME_MAX_LENGTH
  );
  const phone = sanitizeOptionalText(input.phone, PERSON_PHONE_MAX_LENGTH);
  const email = rawEmail ? rawEmail.slice(0, PERSON_EMAIL_MAX_LENGTH) : undefined;
  const notes = sanitizeOptionalText(input.notes, PERSON_NOTES_MAX_LENGTH);

  return {
    valid: true,
    errors: {},
    normalized: {
      name: name.slice(0, PERSON_NAME_MAX_LENGTH),
      ...(role ? { role } : {}),
      relation: input.relation,
      ...(placeId ? { placeId } : {}),
      ...(placeName ? { placeName } : {}),
      ...(phone ? { phone } : {}),
      ...(email ? { email } : {}),
      ...(notes ? { notes } : {}),
    },
  };
}

export function filterPeople(
  people: ReadonlyArray<JourneyPerson>,
  filters: JourneyPersonFilters
): JourneyPerson[] {
  const q = filters.searchQuery.trim().toLowerCase();
  return people
    .filter((person) => {
      if (filters.relation !== 'all' && person.relation !== filters.relation) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        person.name,
        person.role ?? '',
        person.placeName ?? '',
        person.notes ?? '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function getVisitsForPerson(
  visits: ReadonlyArray<JourneyVisit>,
  personId: string
): JourneyVisit[] {
  const cleanId = personId.trim();
  if (!cleanId) return [];
  return [...visits]
    .filter((v) => v.personId === cleanId)
    .sort(compareVisitsReverseChronological);
}

export function getPeopleForPlace(
  people: ReadonlyArray<JourneyPerson>,
  placeId: string
): JourneyPerson[] {
  const cleanId = placeId.trim();
  if (!cleanId) return [];
  return [...people]
    .filter((p) => p.placeId === cleanId)
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function isPersonNameAlreadySaved(
  people: ReadonlyArray<JourneyPerson>,
  name: string
): boolean {
  const clean = name.trim().toLowerCase();
  if (!clean) return false;
  return people.some((p) => p.name.trim().toLowerCase() === clean);
}

export function sanitizePhoneForHref(phone: string): string {
  const cleaned = phone.trim().replace(/[^\d+]/g, '');
  return cleaned || phone.trim();
}
