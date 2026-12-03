import type { Language } from '../../types/legal';
import { JOURNEY_COPY } from './i18n';
import { addDaysToIsoDate } from './journeyStats';
import { isValidIsoDateString } from './journeyUtils';
import {
  JOURNEY_REMINDER_OFFSETS,
  type JourneyActivity,
  type JourneyStatus,
  type ReminderOffset,
} from './types';

export const REMINDER_TIMEZONE = 'Asia/Dhaka';
export const DHAKA_UTC_OFFSET = '+06:00';
export const DEFAULT_REMINDER_TIME = '09:00';
export const REMINDER_DUE_GRACE_MINUTES = 60;
export const REMINDER_SNOOZE_1H_MS = 3_600_000;

export const REMINDER_OFFSET_MS: Record<ReminderOffset, number> = {
  atTime: 0,
  '1h': 3_600_000,
  '1d': 86_400_000,
  '2d': 172_800_000,
};

export type ReminderState = 'none' | 'upcoming' | 'dueSoon' | 'due' | 'overdue';
export type ActiveReminderState = 'dueSoon' | 'due' | 'overdue';

export interface ReminderDismissalEntry {
  fingerprint: string;
  state: ActiveReminderState;
  dismissedAt?: number;
  snoozeUntilMs?: number;
}

export type ReminderDismissalMap = Record<string, ReminderDismissalEntry>;

export interface ActiveReminderItem {
  activity: JourneyActivity;
  state: ActiveReminderState;
  eventMs: number;
  reminderMs: number;
}

const TIME_FORMAT_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

const ACTIVE_STATE_PRIORITY: Record<ActiveReminderState, number> = {
  overdue: 3,
  due: 2,
  dueSoon: 1,
};

export function isEligibleReminderStatus(status: JourneyStatus): boolean {
  return status === 'planned' || status === 'in_progress';
}

export function isValidReminderOffset(value: unknown): value is ReminderOffset {
  return (
    typeof value === 'string' &&
    JOURNEY_REMINDER_OFFSETS.includes(value as ReminderOffset)
  );
}

/**
 * Parses the activity's scheduled event instant in Asia/Dhaka (+06:00)
 * as an absolute UTC epoch timestamp, independent of the device timezone.
 */
export function getActivityEventEpochMs(
  activity: Pick<JourneyActivity, 'date' | 'time'>
): number | null {
  const dateStr = typeof activity.date === 'string' ? activity.date.trim() : '';
  if (!isValidIsoDateString(dateStr)) return null;

  const rawTime =
    typeof activity.time === 'string' ? activity.time.trim() : '';
  const effectiveTime = rawTime || DEFAULT_REMINDER_TIME;
  if (!TIME_FORMAT_REGEX.test(effectiveTime)) return null;

  const parsed = Date.parse(
    `${dateStr}T${effectiveTime}:00${DHAKA_UTC_OFFSET}`
  );
  return Number.isFinite(parsed) ? parsed : null;
}

export function getReminderEpochMs(
  activity: Pick<JourneyActivity, 'date' | 'time' | 'reminderOffset'>
): number | null {
  if (!isValidReminderOffset(activity.reminderOffset)) return null;
  const eventMs = getActivityEventEpochMs(activity);
  if (eventMs === null) return null;
  return eventMs - REMINDER_OFFSET_MS[activity.reminderOffset];
}

export function getReminderState(
  activity: Pick<JourneyActivity, 'date' | 'time' | 'status' | 'reminderOffset'>,
  nowMs: number
): ReminderState {
  if (!Number.isFinite(nowMs)) return 'none';
  if (!isEligibleReminderStatus(activity.status)) return 'none';
  if (!isValidReminderOffset(activity.reminderOffset)) return 'none';

  const eventMs = getActivityEventEpochMs(activity);
  const reminderMs = getReminderEpochMs(activity);
  if (eventMs === null || reminderMs === null) return 'none';

  const graceEndMs = eventMs + REMINDER_DUE_GRACE_MINUTES * 60_000;

  if (nowMs < reminderMs) return 'upcoming';
  if (nowMs < eventMs) return 'dueSoon';
  if (nowMs < graceEndMs) return 'due';
  return 'overdue';
}

export function formatReminderTime(
  activity: Pick<JourneyActivity, 'date' | 'time'>,
  lang: Language
): string {
  const eventMs = getActivityEventEpochMs(activity);
  if (eventMs === null) return '';

  const locale = lang === 'bn' ? 'bn-BD' : 'en-GB';
  try {
    return new Intl.DateTimeFormat(locale, {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
      timeZone: REMINDER_TIMEZONE,
    }).format(new Date(eventMs));
  } catch {
    return activity.time?.trim() || DEFAULT_REMINDER_TIME;
  }
}

export function formatReminderDateTime(
  activity: Pick<JourneyActivity, 'date' | 'time'>,
  lang: Language
): string {
  const eventMs = getActivityEventEpochMs(activity);
  if (eventMs === null) return activity.date;

  const locale = lang === 'bn' ? 'bn-BD' : 'en-GB';
  try {
    return new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
      timeZone: REMINDER_TIMEZONE,
    }).format(new Date(eventMs));
  } catch {
    return `${activity.date} ${activity.time?.trim() || DEFAULT_REMINDER_TIME}`;
  }
}

function toLocalizedDigits(num: number, lang: Language): string {
  if (lang !== 'bn') return String(num);
  const bnDigits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  return String(num)
    .split('')
    .map((ch) => {
      const code = ch.charCodeAt(0) - 48;
      return code >= 0 && code <= 9 ? bnDigits[code] : ch;
    })
    .join('');
}

export function formatReminderStateLabel(
  state: ActiveReminderState,
  eventMs: number,
  nowMs: number,
  lang: Language
): string {
  const copy = JOURNEY_COPY[lang].reminders;
  if (state === 'dueSoon') return copy.dueSoonLabel;
  if (state === 'due') return copy.dueNowLabel;

  const diffMin = Math.max(1, Math.floor((nowMs - eventMs) / 60_000));
  const days = Math.floor(diffMin / (24 * 60));
  const hours = Math.floor((diffMin % (24 * 60)) / 60);
  const minutes = diffMin % 60;

  let durationText: string;
  if (days > 0) {
    const dayUnit = days === 1 ? copy.dayShort : copy.daysShort;
    const hourUnit = hours === 1 ? copy.hourShort : copy.hoursShort;
    durationText =
      hours > 0
        ? `${toLocalizedDigits(days, lang)} ${dayUnit} ${toLocalizedDigits(hours, lang)} ${hourUnit}`
        : `${toLocalizedDigits(days, lang)} ${dayUnit}`;
  } else if (hours > 0) {
    const hourUnit = hours === 1 ? copy.hourShort : copy.hoursShort;
    const minUnit = minutes === 1 ? copy.minuteShort : copy.minutesShort;
    durationText =
      minutes > 0
        ? `${toLocalizedDigits(hours, lang)} ${hourUnit} ${toLocalizedDigits(minutes, lang)} ${minUnit}`
        : `${toLocalizedDigits(hours, lang)} ${hourUnit}`;
  } else {
    const minUnit = diffMin === 1 ? copy.minuteShort : copy.minutesShort;
    durationText = `${toLocalizedDigits(diffMin, lang)} ${minUnit}`;
  }

  return [copy.overdueByPrefix, durationText, copy.overdueBySuffix]
    .filter(Boolean)
    .join(' ');
}

/**
 * Computes tomorrow at 09:00 AM Asia/Dhaka relative to `nowMs`.
 */
export function getTomorrow9AmDhakaMs(nowMs: number): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: REMINDER_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(nowMs));

  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  const dhakaTodayIso = `${year}-${month}-${day}`;
  const tomorrowIso = addDaysToIsoDate(dhakaTodayIso, 1);
  return Date.parse(
    `${tomorrowIso}T${DEFAULT_REMINDER_TIME}:00${DHAKA_UTC_OFFSET}`
  );
}

export function getReminderStorageKey(uid: string): string {
  return `legalJourney.reminders.v1.${uid}`;
}

export function buildReminderFingerprint(
  activity: Pick<JourneyActivity, 'date' | 'time' | 'reminderOffset'>
): string {
  const datePart = typeof activity.date === 'string' ? activity.date.trim() : '';
  const timePart = typeof activity.time === 'string' ? activity.time.trim() : '';
  const offsetPart = activity.reminderOffset ?? '';
  return `${datePart}|${timePart}|${offsetPart}`;
}

function getDefaultStorage(override?: Storage | null): Storage | null {
  if (override !== undefined) return override;
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function isValidEntryShape(raw: unknown): raw is ReminderDismissalEntry {
  if (!raw || typeof raw !== 'object') return false;
  const candidate = raw as Record<string, unknown>;
  if (typeof candidate.fingerprint !== 'string') return false;
  if (
    candidate.state !== 'dueSoon' &&
    candidate.state !== 'due' &&
    candidate.state !== 'overdue'
  ) {
    return false;
  }
  if (
    candidate.dismissedAt !== undefined &&
    typeof candidate.dismissedAt !== 'number'
  ) {
    return false;
  }
  if (
    candidate.snoozeUntilMs !== undefined &&
    typeof candidate.snoozeUntilMs !== 'number'
  ) {
    return false;
  }
  return true;
}

export function readReminderDismissals(
  uid: string,
  storage?: Storage | null
): ReminderDismissalMap {
  const store = getDefaultStorage(storage);
  if (!store || !uid) return {};

  try {
    const raw = store.getItem(getReminderStorageKey(uid));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const clean: ReminderDismissalMap = {};
    for (const [key, val] of Object.entries(parsed)) {
      if (isValidEntryShape(val)) {
        clean[key] = val;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function writeReminderDismissals(
  uid: string,
  map: ReminderDismissalMap,
  storage?: Storage | null
): void {
  const store = getDefaultStorage(storage);
  if (!store || !uid) return;

  try {
    store.setItem(getReminderStorageKey(uid), JSON.stringify(map));
  } catch {
    // Ignore quota or storage security errors cleanly
  }
}

export function pruneReminderDismissals(
  map: ReminderDismissalMap,
  activities: ReadonlyArray<JourneyActivity>
): { next: ReminderDismissalMap; changed: boolean } {
  const byId = new Map<string, JourneyActivity>();
  for (const act of activities) {
    byId.set(act.id, act);
  }

  const next: ReminderDismissalMap = {};
  let changed = false;

  for (const [actId, entry] of Object.entries(map)) {
    const act = byId.get(actId);
    if (
      !act ||
      !isEligibleReminderStatus(act.status) ||
      !isValidReminderOffset(act.reminderOffset) ||
      buildReminderFingerprint(act) !== entry.fingerprint
    ) {
      changed = true;
      continue;
    }
    next[actId] = entry;
  }

  return { next, changed };
}

export function isReminderSuppressed(
  activity: Pick<JourneyActivity, 'id' | 'date' | 'time' | 'reminderOffset'>,
  state: ActiveReminderState,
  nowMs: number,
  dismissals: ReminderDismissalMap
): boolean {
  const entry = dismissals[activity.id];
  if (!entry) return false;

  if (entry.fingerprint !== buildReminderFingerprint(activity)) {
    return false;
  }

  if (typeof entry.snoozeUntilMs === 'number' && nowMs < entry.snoozeUntilMs) {
    return true;
  }

  if (typeof entry.dismissedAt === 'number') {
    return ACTIVE_STATE_PRIORITY[state] <= ACTIVE_STATE_PRIORITY[entry.state];
  }

  return false;
}

export function createDismissEntry(
  activity: Pick<JourneyActivity, 'date' | 'time' | 'reminderOffset'>,
  state: ActiveReminderState,
  nowMs: number
): ReminderDismissalEntry {
  return {
    fingerprint: buildReminderFingerprint(activity),
    state,
    dismissedAt: nowMs,
  };
}

export function createSnoozeEntry(
  activity: Pick<JourneyActivity, 'date' | 'time' | 'reminderOffset'>,
  state: ActiveReminderState,
  snoozeUntilMs: number
): ReminderDismissalEntry {
  return {
    fingerprint: buildReminderFingerprint(activity),
    state,
    snoozeUntilMs,
  };
}

export function getActiveReminders(
  activities: ReadonlyArray<JourneyActivity>,
  nowMs: number,
  dismissals: ReminderDismissalMap
): ActiveReminderItem[] {
  const items: ActiveReminderItem[] = [];

  for (const activity of activities) {
    const state = getReminderState(activity, nowMs);
    if (state !== 'dueSoon' && state !== 'due' && state !== 'overdue') {
      continue;
    }
    if (isReminderSuppressed(activity, state, nowMs, dismissals)) {
      continue;
    }
    const eventMs = getActivityEventEpochMs(activity);
    const reminderMs = getReminderEpochMs(activity);
    if (eventMs === null || reminderMs === null) continue;

    items.push({
      activity,
      state,
      eventMs,
      reminderMs,
    });
  }

  return items.sort((a, b) => {
    const urgencyDiff =
      ACTIVE_STATE_PRIORITY[b.state] - ACTIVE_STATE_PRIORITY[a.state];
    if (urgencyDiff !== 0) return urgencyDiff;
    if (a.eventMs !== b.eventMs) return a.eventMs - b.eventMs;
    return a.activity.title.localeCompare(b.activity.title);
  });
}
