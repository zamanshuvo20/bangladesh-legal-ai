import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_REMINDER_TIME,
  DHAKA_UTC_OFFSET,
  REMINDER_DUE_GRACE_MINUTES,
  REMINDER_OFFSET_MS,
  REMINDER_TIMEZONE,
  buildReminderFingerprint,
  createDismissEntry,
  createSnoozeEntry,
  formatReminderStateLabel,
  formatReminderTime,
  getActiveReminders,
  getActivityEventEpochMs,
  getReminderEpochMs,
  getReminderState,
  getTomorrow9AmDhakaMs,
  pruneReminderDismissals,
  readReminderDismissals,
  writeReminderDismissals,
  type ReminderDismissalMap,
} from './journeyReminders';
import { validateActivityInput } from './journeyUtils';
import {
  buildCreateActivityPayload,
  buildUpdateActivityPayload,
  mapJourneyActivityDoc,
} from './service';
import type { JourneyActivity } from './types';

function makeActivity(
  overrides: Partial<JourneyActivity> = {}
): JourneyActivity {
  return {
    id: 'act-1',
    title: 'Labour Court Hearing',
    description: '',
    type: 'hearing',
    isGoal: false,
    date: '2026-06-15',
    time: '10:30',
    reminderOffset: '1h',
    priority: 'high',
    status: 'planned',
    ...overrides,
  };
}

test('constants match Dhaka specification and timezone formatting uses Asia/Dhaka', () => {
  assert.equal(REMINDER_TIMEZONE, 'Asia/Dhaka');
  assert.equal(DHAKA_UTC_OFFSET, '+06:00');
  assert.equal(DEFAULT_REMINDER_TIME, '09:00');
  assert.equal(REMINDER_DUE_GRACE_MINUTES, 60);
  assert.deepEqual(REMINDER_OFFSET_MS, {
    atTime: 0,
    '1h': 3_600_000,
    '1d': 86_400_000,
    '2d': 172_800_000,
  });

  // 10:30 AM Dhaka on 2026-06-15 is 04:30:00Z
  const act = makeActivity({ date: '2026-06-15', time: '10:30' });
  const eventMs = getActivityEventEpochMs(act);
  assert.equal(eventMs, Date.parse('2026-06-15T10:30:00+06:00'));

  const formatted = formatReminderTime(act, 'en');
  assert.ok(formatted.includes('10:30'), `Expected 10:30 in "${formatted}"`);
});

test('reminder epoch calculation handles each offset, default 09:00 time, and midnight/month/year boundaries', () => {
  const noTimeAct = makeActivity({
    date: '2026-06-15',
    time: undefined,
    reminderOffset: '1h',
  });
  assert.equal(
    getActivityEventEpochMs(noTimeAct),
    Date.parse('2026-06-15T09:00:00+06:00')
  );
  assert.equal(
    getReminderEpochMs(noTimeAct),
    Date.parse('2026-06-15T08:00:00+06:00')
  );

  // atTime
  assert.equal(
    getReminderEpochMs(makeActivity({ reminderOffset: 'atTime' })),
    Date.parse('2026-06-15T10:30:00+06:00')
  );

  // 00:30 with 1h crosses to previous date 23:30
  const midnightCross = makeActivity({
    date: '2026-05-10',
    time: '00:30',
    reminderOffset: '1h',
  });
  assert.equal(
    getReminderEpochMs(midnightCross),
    Date.parse('2026-05-09T23:30:00+06:00')
  );

  // 1d
  assert.equal(
    getReminderEpochMs(
      makeActivity({ date: '2026-03-01', time: '09:00', reminderOffset: '1d' })
    ),
    Date.parse('2026-02-28T09:00:00+06:00')
  );

  // 2d across month and year end: 2027-01-01 09:00 -> 2026-12-30 09:00
  const yearCross = makeActivity({
    date: '2027-01-01',
    time: '09:00',
    reminderOffset: '2d',
  });
  assert.equal(
    getReminderEpochMs(yearCross),
    Date.parse('2026-12-30T09:00:00+06:00')
  );

  // Invalid date / time / missing offset return null
  assert.equal(
    getActivityEventEpochMs({ date: '2026-02-30', time: '09:00' }),
    null
  );
  assert.equal(
    getActivityEventEpochMs({ date: '2026-06-15', time: '25:00' }),
    null
  );
  assert.equal(
    getReminderEpochMs(makeActivity({ reminderOffset: undefined })),
    null
  );
});

test('getReminderState hits exact boundary transitions and returns none for ineligible cases', () => {
  const act = makeActivity({
    date: '2026-06-15',
    time: '10:00',
    reminderOffset: '1h',
  });
  const reminderMs = Date.parse('2026-06-15T09:00:00+06:00');
  const eventMs = Date.parse('2026-06-15T10:00:00+06:00');
  const graceEndMs = eventMs + 60 * 60_000; // 11:00 Dhaka

  assert.equal(getReminderState(act, reminderMs - 1), 'upcoming');
  assert.equal(getReminderState(act, reminderMs), 'dueSoon');
  assert.equal(getReminderState(act, eventMs - 1), 'dueSoon');
  assert.equal(getReminderState(act, eventMs), 'due');
  assert.equal(getReminderState(act, graceEndMs - 1), 'due');
  assert.equal(getReminderState(act, graceEndMs), 'overdue');

  // atTime skips dueSoon cleanly
  const atTimeAct = makeActivity({
    date: '2026-06-15',
    time: '10:00',
    reminderOffset: 'atTime',
  });
  assert.equal(getReminderState(atTimeAct, eventMs - 1), 'upcoming');
  assert.equal(getReminderState(atTimeAct, eventMs), 'due');
  assert.equal(getReminderState(atTimeAct, graceEndMs), 'overdue');

  // Non-eligible statuses, missing offset, invalid date => none
  assert.equal(
    getReminderState(makeActivity({ status: 'done' }), eventMs),
    'none'
  );
  assert.equal(
    getReminderState(makeActivity({ status: 'missed' }), eventMs),
    'none'
  );
  assert.equal(
    getReminderState(makeActivity({ status: 'cancelled' }), eventMs),
    'none'
  );
  assert.equal(
    getReminderState(makeActivity({ status: 'in_progress', time: '10:00' }), eventMs),
    'due'
  );
  assert.equal(
    getReminderState(makeActivity({ reminderOffset: undefined }), eventMs),
    'none'
  );
  assert.equal(
    getReminderState(makeActivity({ date: 'invalid-date' }), eventMs),
    'none'
  );
});

test('tomorrow 9:00 AM Dhaka helper and overdue duration formatting work in EN and BN', () => {
  // 2026-06-15 22:00 Dhaka (16:00 UTC) -> tomorrow Dhaka is 2026-06-16 09:00+06:00
  const nightDhakaMs = Date.parse('2026-06-15T22:00:00+06:00');
  assert.equal(
    getTomorrow9AmDhakaMs(nightDhakaMs),
    Date.parse('2026-06-16T09:00:00+06:00')
  );

  const eventMs = Date.parse('2026-06-15T09:00:00+06:00');
  const enOverdue = formatReminderStateLabel(
    'overdue',
    eventMs,
    eventMs + 90 * 60_000,
    'en'
  );
  assert.ok(enOverdue.includes('1 hr') && enOverdue.includes('30 min'));

  const bnOverdue = formatReminderStateLabel(
    'overdue',
    eventMs,
    eventMs + 90 * 60_000,
    'bn'
  );
  assert.ok(bnOverdue.includes('১') && bnOverdue.includes('৩০'));
});

test('dismissal escalation, fingerprint change, snooze expiry, pruning, and corrupted/throwing storage resilience', () => {
  const act = makeActivity({
    id: 'act-a',
    date: '2026-06-15',
    time: '10:00',
    reminderOffset: '1h',
  });
  const dueSoonNow = Date.parse('2026-06-15T09:15:00+06:00');
  const dueNow = Date.parse('2026-06-15T10:05:00+06:00');
  const overdueNow = Date.parse('2026-06-15T11:05:00+06:00');

  // Dismissed at dueSoon -> hidden at dueSoon, re-shows on escalation to due
  let dismissals: ReminderDismissalMap = {
    'act-a': createDismissEntry(act, 'dueSoon', dueSoonNow),
  };
  assert.equal(getActiveReminders([act], dueSoonNow, dismissals).length, 0);
  assert.equal(getActiveReminders([act], dueNow, dismissals).length, 1);

  // Fingerprint mismatch re-shows immediately
  dismissals = {
    'act-a': createDismissEntry(act, 'overdue', overdueNow),
  };
  const editedTimeAct = makeActivity({
    id: 'act-a',
    date: '2026-06-15',
    time: '11:00',
    reminderOffset: '1h',
  });
  assert.equal(
    buildReminderFingerprint(editedTimeAct) !== buildReminderFingerprint(act),
    true
  );
  assert.equal(
    getActiveReminders([editedTimeAct], overdueNow, dismissals).length,
    1
  );

  // Snooze hides until snoozeUntilMs and re-shows once expired
  const snoozeUntil = dueNow + 3_600_000;
  dismissals = {
    'act-a': createSnoozeEntry(act, 'due', snoozeUntil),
  };
  assert.equal(getActiveReminders([act], snoozeUntil - 1, dismissals).length, 0);
  assert.equal(getActiveReminders([act], snoozeUntil, dismissals).length, 1);

  // Sorting: overdue before due before dueSoon
  const actOverdue = makeActivity({
    id: 'act-ov',
    date: '2026-06-15',
    time: '09:00',
    reminderOffset: '1h',
  });
  const actDue = makeActivity({
    id: 'act-du',
    date: '2026-06-15',
    time: '10:30',
    reminderOffset: '1h',
  });
  const actSoon = makeActivity({
    id: 'act-sn',
    date: '2026-06-15',
    time: '11:30',
    reminderOffset: '1h',
  });
  const sorted = getActiveReminders(
    [actSoon, actDue, actOverdue],
    Date.parse('2026-06-15T10:45:00+06:00'),
    {}
  );
  assert.deepEqual(
    sorted.map((item) => item.activity.id),
    ['act-ov', 'act-du', 'act-sn']
  );

  // Prune removed activities and mismatched fingerprints
  const pruned = pruneReminderDismissals(
    {
      'act-a': createDismissEntry(act, 'due', dueNow),
      'deleted-act': createDismissEntry(act, 'due', dueNow),
    },
    [act]
  );
  assert.equal(pruned.changed, true);
  assert.deepEqual(Object.keys(pruned.next), ['act-a']);

  // Corrupted JSON storage does not crash
  const corruptedStorage = {
    getItem: () => '{not-valid-json',
    setItem: () => {},
  } as unknown as Storage;
  assert.deepEqual(readReminderDismissals('user-1', corruptedStorage), {});

  // Throwing storage does not crash on read or write
  const throwingStorage = {
    getItem: () => {
      throw new Error('Quota or security error');
    },
    setItem: () => {
      throw new Error('Quota exceeded');
    },
  } as unknown as Storage;
  assert.deepEqual(readReminderDismissals('user-1', throwingStorage), {});
  assert.doesNotThrow(() =>
    writeReminderDismissals('user-1', dismissals, throwingStorage)
  );
});

test('activity mappers, validator, and payload builders handle reminderOffset cleanly', () => {
  const validCreate = validateActivityInput(
    {
      title: 'Court Hearing',
      type: 'hearing',
      isGoal: false,
      date: '2026-06-15',
      reminderOffset: '1d',
      priority: 'high',
    },
    'en'
  );
  assert.equal(validCreate.valid, true);
  assert.equal(validCreate.normalized?.reminderOffset, '1d');

  const noReminderPayload = buildCreateActivityPayload({
    title: 'Court Hearing',
    type: 'hearing',
    isGoal: false,
    date: '2026-06-15',
    priority: 'high',
  });
  assert.equal('reminderOffset' in noReminderPayload, false);

  const setUpdate = buildUpdateActivityPayload({ reminderOffset: '2d' });
  assert.equal(setUpdate.reminderOffset, '2d');

  const clearUpdate = buildUpdateActivityPayload({ reminderOffset: null });
  assert.ok('reminderOffset' in clearUpdate); // deleteField() sentinel

  const noChangeUpdate = buildUpdateActivityPayload({ title: 'Renamed' });
  assert.equal('reminderOffset' in noChangeUpdate, false);

  assert.throws(() =>
    buildUpdateActivityPayload({
      reminderOffset: '5h' as JourneyActivity['reminderOffset'],
    })
  );

  // mapJourneyActivityDoc ignores invalid reminderOffset and keeps legacy docs working
  const mappedInvalid = mapJourneyActivityDoc('a1', {
    title: 'Old Doc',
    description: '',
    type: 'hearing',
    isGoal: false,
    date: '2026-06-15',
    reminderOffset: 'bogus',
    priority: 'medium',
    status: 'planned',
  });
  assert.equal('reminderOffset' in mappedInvalid, false);

  const mappedValid = mapJourneyActivityDoc('a2', {
    title: 'Reminder Doc',
    description: '',
    type: 'hearing',
    isGoal: false,
    date: '2026-06-15',
    reminderOffset: '1h',
    priority: 'medium',
    status: 'planned',
  });
  assert.equal(mappedValid.reminderOffset, '1h');
});
