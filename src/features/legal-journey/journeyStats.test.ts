import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OVERVIEW_WEEK_START_DAY,
  addDaysToIsoDate,
  computePeriodStats,
  diffIsoDatesInDays,
  formatCountdownLabel,
  getNextCriticalActivity,
  getNextDays,
  getOverdue,
  getPendingNextActions,
  getPeriodRange,
  getRecentVisits,
  getToday,
  shiftPeriodAnchor,
} from './journeyStats';
import type { JourneyActivity, JourneyVisit } from './types';

test('OVERVIEW_WEEK_START_DAY defaults to Saturday (6) and local date math handles month/leap boundaries', () => {
  assert.equal(OVERVIEW_WEEK_START_DAY, 6);
  assert.equal(addDaysToIsoDate('2026-01-31', 1), '2026-02-01');
  assert.equal(addDaysToIsoDate('2024-02-28', 1), '2024-02-29');
  assert.equal(addDaysToIsoDate('2025-02-28', 1), '2025-03-01');
  assert.equal(diffIsoDatesInDays('2026-05-10', '2026-05-10'), 0);
  assert.equal(diffIsoDatesInDays('2026-05-10', '2026-05-13'), 3);
  assert.equal(diffIsoDatesInDays('2026-05-10', '2026-05-08'), -2);
});

test('getPeriodRange calculates Saturday-to-Friday week ranges accurately across every weekday', () => {
  // 2026-05-09 is Saturday, 2026-05-10 is Sunday, 2026-05-15 is Friday
  const fromSaturday = getPeriodRange('2026-05-09', 'week');
  assert.equal(fromSaturday.startDate, '2026-05-09');
  assert.equal(fromSaturday.endDate, '2026-05-15');
  assert.equal(fromSaturday.dates.length, 7);

  const fromThursday = getPeriodRange('2026-05-14', 'week');
  assert.equal(fromThursday.startDate, '2026-05-09');
  assert.equal(fromThursday.endDate, '2026-05-15');

  const fromFriday = getPeriodRange('2026-05-15', 'week');
  assert.equal(fromFriday.startDate, '2026-05-09');
  assert.equal(fromFriday.endDate, '2026-05-15');

  // Next Saturday starts a new week
  const nextWeek = getPeriodRange('2026-05-16', 'week');
  assert.equal(nextWeek.startDate, '2026-05-16');
  assert.equal(nextWeek.endDate, '2026-05-22');
});

test('getPeriodRange calculates month ranges accurately including leap years and shiftPeriodAnchor avoids day overflow', () => {
  const feb2024 = getPeriodRange('2024-02-15', 'month');
  assert.equal(feb2024.startDate, '2024-02-01');
  assert.equal(feb2024.endDate, '2024-02-29');
  assert.equal(feb2024.dates.length, 29);

  const may2026 = getPeriodRange('2026-05-10', 'month');
  assert.equal(may2026.startDate, '2026-05-01');
  assert.equal(may2026.endDate, '2026-05-31');
  assert.equal(may2026.dates.length, 31);

  assert.equal(shiftPeriodAnchor('2026-01-31', 'month', 1), '2026-02-01');
  assert.equal(shiftPeriodAnchor('2026-03-31', 'month', -1), '2026-02-01');
  assert.equal(shiftPeriodAnchor('2026-05-10', 'week', -1), '2026-05-03');
  assert.equal(shiftPeriodAnchor('2026-05-10', 'week', 1), '2026-05-17');
});

test('getOverdue, getToday, getNextDays, getNextCriticalActivity, and formatCountdownLabel work properly', () => {
  const today = '2026-05-10';
  const activities: JourneyActivity[] = [
    {
      id: 'overdue-1',
      title: 'Overdue submission',
      description: '',
      type: 'submission',
      isGoal: false,
      date: '2026-05-08',
      priority: 'high',
      status: 'planned',
    },
    {
      id: 'past-done',
      title: 'Completed past meeting',
      description: '',
      type: 'meeting',
      isGoal: false,
      date: '2026-05-07',
      priority: 'medium',
      status: 'done',
    },
    {
      id: 'past-hearing',
      title: 'Old hearing',
      description: '',
      type: 'hearing',
      isGoal: false,
      date: '2026-05-09',
      priority: 'high',
      status: 'in_progress',
    },
    {
      id: 'today-late',
      title: 'Afternoon follow-up',
      description: '',
      type: 'follow_up',
      isGoal: false,
      date: '2026-05-10',
      time: '15:00',
      priority: 'medium',
      status: 'planned',
    },
    {
      id: 'today-early',
      title: 'Morning office visit',
      description: '',
      type: 'office_visit',
      isGoal: false,
      date: '2026-05-10',
      time: '09:30',
      priority: 'high',
      status: 'in_progress',
    },
    {
      id: 'upcoming-hearing',
      title: 'Labour Court Hearing',
      description: '',
      type: 'hearing',
      isGoal: false,
      date: '2026-05-13',
      time: '10:30',
      locationName: 'First Labour Court, Dhaka',
      priority: 'high',
      status: 'planned',
    },
    {
      id: 'upcoming-cancelled-deadline',
      title: 'Cancelled deadline',
      description: '',
      type: 'deadline',
      isGoal: false,
      date: '2026-05-11',
      priority: 'high',
      status: 'cancelled',
    },
    {
      id: 'beyond-7-days',
      title: 'Next month deadline',
      description: '',
      type: 'deadline',
      isGoal: false,
      date: '2026-05-25',
      priority: 'medium',
      status: 'planned',
    },
  ];

  // Overdue includes only planned/in_progress strictly before today
  assert.deepEqual(
    getOverdue(activities, today).map((a) => a.id),
    ['overdue-1', 'past-hearing']
  );

  // Today sorted by time ascending
  assert.deepEqual(
    getToday(activities, today).map((a) => a.id),
    ['today-early', 'today-late']
  );

  // Next 7 days excludes today, cancelled, and dates > today + 7
  const next7 = getNextDays(activities, today, 7);
  assert.equal(next7.length, 1);
  assert.equal(next7[0].date, '2026-05-13');
  assert.deepEqual(
    next7[0].activities.map((a) => a.id),
    ['upcoming-hearing']
  );

  // Next critical activity skips past hearings and cancelled deadlines
  const critical = getNextCriticalActivity(activities, today);
  assert.ok(critical);
  assert.equal(critical.activity.id, 'upcoming-hearing');
  assert.equal(critical.daysLeft, 3);

  assert.equal(formatCountdownLabel(0, 'en'), 'today');
  assert.equal(formatCountdownLabel(1, 'en'), 'tomorrow');
  assert.equal(formatCountdownLabel(3, 'en'), 'in 3 days');
  assert.equal(formatCountdownLabel(0, 'bn'), 'আজ');
  assert.equal(formatCountdownLabel(1, 'bn'), 'আগামীকাল');
  assert.equal(formatCountdownLabel(3, 'bn'), '3 দিন বাকি');
});

test('getRecentVisits and getPendingNextActions filter covered follow-ups accurately', () => {
  const visits: JourneyVisit[] = [
    {
      id: 'v-old-pending',
      placeName: 'DIFE Dhaka',
      visitDate: '2026-05-02',
      activityId: 'orig-act-1',
      nextAction: 'Collect inspection report',
      documentsSubmitted: [],
      documentsReceived: [],
      outcome: 'partial',
    },
    {
      id: 'v-covered',
      placeName: 'First Labour Court',
      visitDate: '2026-05-05',
      nextAction: 'Submit rejoinder affidavit',
      documentsSubmitted: [],
      documentsReceived: [],
      outcome: 'completed',
    },
    {
      id: 'v-cancelled-followup',
      placeName: 'Legal Aid Office',
      visitDate: '2026-05-08',
      nextAction: 'Bring witness statement',
      documentsSubmitted: [],
      documentsReceived: [],
      outcome: 'rescheduled',
    },
    {
      id: 'v-no-next-action',
      placeName: 'Police Station',
      visitDate: '2026-05-10',
      documentsSubmitted: [],
      documentsReceived: [],
      outcome: 'completed',
    },
  ];

  const activities: JourneyActivity[] = [
    {
      id: 'orig-act-1',
      title: 'Collect inspection report',
      description: '',
      type: 'follow_up',
      isGoal: false,
      date: '2026-05-02', // linked as source activityId — must NOT count as later follow-up
      priority: 'medium',
      status: 'done',
    },
    {
      id: 'act-followup-covered',
      title: 'Submit rejoinder affidavit',
      description: 'From visit',
      type: 'follow_up',
      isGoal: false,
      date: '2026-05-09',
      locationName: 'First Labour Court',
      priority: 'medium',
      status: 'planned',
    },
    {
      id: 'act-followup-cancelled',
      title: 'Bring witness statement',
      description: '',
      type: 'follow_up',
      isGoal: false,
      date: '2026-05-11',
      priority: 'medium',
      status: 'cancelled', // cancelled does NOT cover pending nextAction
    },
  ];

  assert.deepEqual(
    getRecentVisits(visits, 3).map((v) => v.id),
    ['v-no-next-action', 'v-cancelled-followup', 'v-covered']
  );

  const pending = getPendingNextActions(visits, activities);
  assert.deepEqual(
    pending.map((p) => p.visit.id),
    ['v-cancelled-followup', 'v-old-pending']
  );
});

test('computePeriodStats handles empty period (0% divide-by-zero) and aggregates counts, breakdowns, and top-5 lists', () => {
  const range = getPeriodRange('2026-05-10', 'week'); // 2026-05-09 .. 2026-05-15

  const emptyStats = computePeriodStats({
    activities: [],
    visits: [],
    range,
    todayDate: '2026-05-10',
  });
  assert.equal(emptyStats.totalActivities, 0);
  assert.equal(emptyStats.completionRate, 0);
  assert.equal(emptyStats.visitsCount, 0);
  assert.equal(emptyStats.distinctPlacesVisited, 0);
  assert.equal(emptyStats.distinctPeopleMet, 0);
  assert.equal(emptyStats.dailyActivityCounts.length, 7);

  const activities: JourneyActivity[] = [
    {
      id: 'a1',
      title: 'Hearing 1',
      description: '',
      type: 'hearing',
      isGoal: false,
      date: '2026-05-09',
      priority: 'high',
      status: 'done',
    },
    {
      id: 'a2',
      title: 'Submission 1',
      description: '',
      type: 'submission',
      isGoal: false,
      date: '2026-05-10',
      priority: 'medium',
      status: 'done',
    },
    {
      id: 'a3',
      title: 'Office Visit 1',
      description: '',
      type: 'office_visit',
      isGoal: false,
      date: '2026-05-12',
      priority: 'medium',
      status: 'planned',
    },
    {
      id: 'a4',
      title: 'Missed step',
      description: '',
      type: 'follow_up',
      isGoal: false,
      date: '2026-05-09',
      priority: 'low',
      status: 'missed',
    },
    {
      id: 'a5',
      title: 'Cancelled step',
      description: '',
      type: 'meeting',
      isGoal: false,
      date: '2026-05-11',
      priority: 'low',
      status: 'cancelled',
    },
    {
      id: 'outside-range',
      title: 'Next week meeting',
      description: '',
      type: 'meeting',
      isGoal: false,
      date: '2026-05-20',
      priority: 'low',
      status: 'planned',
    },
  ];

  const visits: JourneyVisit[] = Array.from({ length: 6 }, (_, i) => ({
    id: `v-${i + 1}`,
    placeId: `p-${i + 1}`,
    placeName: `Place ${i + 1}`,
    visitDate: '2026-05-10',
    personId: `per-${i + 1}`,
    personMet: `Person ${i + 1}`,
    documentsSubmitted: [],
    documentsReceived: [],
    outcome: i % 2 === 0 ? 'completed' : 'partial',
  }));
  // Add a 2nd visit to Place 1 and Person 1 to verify ranking & distinct counting
  visits.push({
    id: 'v-7',
    placeId: 'p-1',
    placeName: 'Place 1',
    visitDate: '2026-05-12',
    personId: 'per-1',
    personMet: 'Person 1',
    documentsSubmitted: [],
    documentsReceived: [],
    outcome: 'completed',
  });

  const stats = computePeriodStats({
    activities,
    visits,
    range,
    todayDate: '2026-05-10',
  });

  assert.equal(stats.totalActivities, 5);
  assert.equal(stats.completed, 2);
  assert.equal(stats.pending, 1);
  assert.equal(stats.missed, 1);
  assert.equal(stats.cancelled, 1);
  assert.equal(stats.completionRate, 40); // 2 / 5 = 40%
  assert.equal(stats.visitsCount, 7);
  assert.equal(stats.distinctPlacesVisited, 6);
  assert.equal(stats.distinctPeopleMet, 6);
  assert.equal(stats.topPlaces.length, 5);
  assert.equal(stats.topPlaces[0].placeName, 'Place 1');
  assert.equal(stats.topPlaces[0].count, 2);
  assert.equal(stats.topPeople.length, 5);
  assert.equal(stats.topPeople[0].name, 'Person 1');
  assert.equal(stats.topPeople[0].count, 2);
  assert.equal(stats.visitedLocations.length, 6);
  assert.deepEqual(
    stats.completedActivities.map((a) => a.id),
    ['a1', 'a2']
  );
  assert.deepEqual(
    stats.pendingActivities.map((a) => a.id),
    ['a3']
  );
  assert.deepEqual(
    stats.upcomingAppointments.map((a) => a.id),
    ['a3']
  );

  const dayMay09 = stats.dailyActivityCounts.find((d) => d.date === '2026-05-09');
  assert.deepEqual(dayMay09, {
    date: '2026-05-09',
    total: 2,
    completed: 1,
    pending: 0,
  });
});
