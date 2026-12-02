import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDashboardCounts,
  filterActivities,
  formatDisplayTime,
  groupActivitiesForTimeline,
  isActivityOverdue,
  isValidIsoDateString,
  validateActivityInput,
} from './journeyUtils';
import {
  buildCreateActivityPayload,
  buildUpdateActivityPayload,
  mapJourneyActivityDoc,
} from './service';
import type { JourneyActivity, JourneyFilters } from './types';

const SAMPLE_ACTIVITIES: JourneyActivity[] = [
  {
    id: 'act-past-overdue',
    title: 'Submit written objection at DIFE',
    description: 'Carry signed copy and salary slips',
    type: 'submission',
    isGoal: false,
    date: '2026-05-08',
    time: '10:30',
    locationName: 'DIFE Dhaka Office',
    priority: 'high',
    status: 'planned',
  },
  {
    id: 'act-past-done',
    title: 'Initial consultation with legal aid',
    description: '',
    type: 'meeting',
    isGoal: false,
    date: '2026-05-05',
    priority: 'medium',
    status: 'done',
  },
  {
    id: 'act-past-cancelled',
    title: 'Old cancelled appointment',
    description: '',
    type: 'office_visit',
    isGoal: false,
    date: '2026-05-06',
    priority: 'low',
    status: 'cancelled',
  },
  {
    id: 'act-today-1',
    title: 'Labour Court hearing',
    description: 'Room 4',
    type: 'hearing',
    isGoal: false,
    date: '2026-05-10',
    time: '09:30',
    locationName: 'First Labour Court, Dhaka',
    priority: 'high',
    status: 'in_progress',
  },
  {
    id: 'act-today-untimed',
    title: 'Organize attendance register copies',
    description: '',
    type: 'other',
    isGoal: true,
    date: '2026-05-10',
    priority: 'low',
    status: 'planned',
  },
  {
    id: 'act-upcoming-goal',
    title: 'Recover unpaid overtime wages',
    description: 'Final settlement goal',
    type: 'deadline',
    isGoal: true,
    date: '2026-05-20',
    time: '16:00',
    priority: 'high',
    status: 'planned',
  },
  {
    id: 'act-upcoming-cancelled',
    title: 'Cancelled follow-up',
    description: '',
    type: 'follow_up',
    isGoal: false,
    date: '2026-05-15',
    priority: 'low',
    status: 'cancelled',
  },
];

const TODAY = '2026-05-10';

test('isValidIsoDateString rejects invalid calendar dates and accepts real YYYY-MM-DD dates', () => {
  assert.equal(isValidIsoDateString('2026-05-10'), true);
  assert.equal(isValidIsoDateString('2024-02-29'), true);
  assert.equal(isValidIsoDateString('2025-02-29'), false);
  assert.equal(isValidIsoDateString('2026-13-01'), false);
  assert.equal(isValidIsoDateString('10-05-2026'), false);
});

test('isActivityOverdue flags planned or in_progress activities strictly before today', () => {
  assert.equal(
    isActivityOverdue({ date: '2026-05-09', status: 'planned' }, TODAY),
    true
  );
  assert.equal(
    isActivityOverdue({ date: '2026-05-09', status: 'in_progress' }, TODAY),
    true
  );
  assert.equal(
    isActivityOverdue({ date: '2026-05-09', status: 'done' }, TODAY),
    false
  );
  assert.equal(
    isActivityOverdue({ date: '2026-05-09', status: 'missed' }, TODAY),
    false
  );
  assert.equal(
    isActivityOverdue({ date: '2026-05-09', status: 'cancelled' }, TODAY),
    false
  );
  assert.equal(
    isActivityOverdue({ date: TODAY, status: 'planned' }, TODAY),
    false
  );
  assert.equal(
    isActivityOverdue({ date: '2026-05-11', status: 'planned' }, TODAY),
    false
  );
});

test('computeDashboardCounts calculates today, upcoming, overdue, and done accurately', () => {
  const counts = computeDashboardCounts(SAMPLE_ACTIVITIES, TODAY);
  assert.deepEqual(counts, {
    today: 2,
    upcoming: 1, // cancelled upcoming excluded
    overdue: 1,
    done: 1,
  });
});

test('filterActivities filters by searchQuery, status, type, priority, and goalsOnly', () => {
  const base: JourneyFilters = {
    searchQuery: '',
    status: 'all',
    type: 'all',
    priority: 'all',
    goalsOnly: false,
  };

  assert.equal(filterActivities(SAMPLE_ACTIVITIES, base).length, SAMPLE_ACTIVITIES.length);

  const goalsOnly = filterActivities(SAMPLE_ACTIVITIES, {
    ...base,
    goalsOnly: true,
  });
  assert.deepEqual(
    goalsOnly.map((a) => a.id),
    ['act-today-untimed', 'act-upcoming-goal']
  );

  const searchDife = filterActivities(SAMPLE_ACTIVITIES, {
    ...base,
    searchQuery: 'dife',
  });
  assert.deepEqual(
    searchDife.map((a) => a.id),
    ['act-past-overdue']
  );

  const combined = filterActivities(SAMPLE_ACTIVITIES, {
    ...base,
    status: 'planned',
    priority: 'high',
    type: 'deadline',
  });
  assert.deepEqual(
    combined.map((a) => a.id),
    ['act-upcoming-goal']
  );
});

test('groupActivitiesForTimeline groups chronologically into Past, Today, and Upcoming with timed before untimed', () => {
  const grouped = groupActivitiesForTimeline(SAMPLE_ACTIVITIES, TODAY);

  assert.deepEqual(
    grouped.past.map((g) => g.date),
    ['2026-05-05', '2026-05-06', '2026-05-08']
  );
  assert.deepEqual(
    grouped.today.map((g) => g.date),
    ['2026-05-10']
  );
  assert.deepEqual(
    grouped.today[0].activities.map((a) => a.id),
    ['act-today-1', 'act-today-untimed']
  );
  assert.deepEqual(
    grouped.upcoming.map((g) => g.date),
    ['2026-05-15', '2026-05-20']
  );
});

test('validateActivityInput enforces required title and date and optional HH:mm format', () => {
  const invalidEmpty = validateActivityInput(
    {
      title: '   ',
      type: 'hearing',
      isGoal: false,
      date: '',
      priority: 'medium',
    },
    'en'
  );
  assert.equal(invalidEmpty.valid, false);
  assert.ok(invalidEmpty.errors.title);
  assert.ok(invalidEmpty.errors.date);

  const invalidTime = validateActivityInput(
    {
      title: 'Valid title',
      type: 'hearing',
      isGoal: false,
      date: '2026-05-12',
      time: '25:99',
      priority: 'high',
    },
    'bn'
  );
  assert.equal(invalidTime.valid, false);
  assert.ok(invalidTime.errors.time);

  const valid = validateActivityInput(
    {
      title: '  File complaint  ',
      description: '  Bring copies  ',
      type: 'submission',
      isGoal: true,
      date: '2026-05-12',
      time: '14:15',
      locationName: '  DIFE  ',
      priority: 'high',
      status: 'planned',
    },
    'en'
  );
  assert.equal(valid.valid, true);
  assert.equal(valid.normalized?.title, 'File complaint');
  assert.equal(valid.normalized?.locationName, 'DIFE');
  assert.equal(valid.normalized?.isGoal, true);
});

test('formatDisplayTime converts 24h HH:mm cleanly', () => {
  assert.equal(formatDisplayTime('09:30'), '9:30 AM');
  assert.equal(formatDisplayTime('00:05'), '12:05 AM');
  assert.equal(formatDisplayTime('13:45'), '1:45 PM');
  assert.equal(formatDisplayTime('invalid'), '');
});

test('service payload builders sanitize inputs, omit blank optionals on create, and delete cleared optionals on update', () => {
  const createPayload = buildCreateActivityPayload({
    title: '  Meet union representative ',
    description: '',
    type: 'meeting',
    isGoal: false,
    date: '2026-06-01',
    time: '',
    locationName: '   ',
    priority: 'medium',
  });

  assert.equal(createPayload.title, 'Meet union representative');
  assert.equal('time' in createPayload, false);
  assert.equal('locationName' in createPayload, false);
  assert.ok('createdAt' in createPayload);
  assert.ok('updatedAt' in createPayload);

  const updatePayload = buildUpdateActivityPayload({
    title: 'Updated hearing',
    locationName: '',
    status: 'done',
  });
  assert.equal(updatePayload.title, 'Updated hearing');
  assert.equal(updatePayload.status, 'done');
  assert.ok('locationName' in updatePayload); // deleteField() sentinel

  assert.throws(() => buildUpdateActivityPayload({ title: '   ' }));
  assert.throws(() => buildUpdateActivityPayload({ date: 'bad-date' }));
});

test('mapJourneyActivityDoc normalizes unknown enum values safely', () => {
  const mapped = mapJourneyActivityDoc('doc-1', {
    title: 'Hearing',
    description: 'Notes',
    type: 'unknown_type',
    isGoal: 1,
    date: '2026-05-10',
    priority: 'ultra',
    status: 'weird',
  });

  assert.equal(mapped.id, 'doc-1');
  assert.equal(mapped.type, 'other');
  assert.equal(mapped.priority, 'medium');
  assert.equal(mapped.status, 'planned');
  assert.equal(mapped.isGoal, true);
});
