import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPrefillActivityFromVisit,
  computeDashboardCounts,
  filterActivities,
  filterPeople,
  filterPlaces,
  filterVisits,
  formatDisplayTime,
  getPeopleForPlace,
  getVisitsForPerson,
  getVisitsForPlace,
  groupActivitiesForTimeline,
  groupVisitsByMonth,
  isActivityOverdue,
  isPersonNameAlreadySaved,
  isValidIsoDateString,
  sanitizeDocumentList,
  sanitizePhoneForHref,
  validateActivityInput,
  validatePersonInput,
  validatePlaceInput,
  validateVisitInput,
} from './journeyUtils';
import {
  buildCreateActivityPayload,
  buildCreatePersonPayload,
  buildCreatePlacePayload,
  buildCreateVisitPayload,
  buildUpdateActivityPayload,
  buildUpdatePersonPayload,
  buildUpdatePlacePayload,
  buildUpdateVisitPayload,
  mapJourneyActivityDoc,
  mapJourneyPersonDoc,
  mapJourneyPlaceDoc,
  mapJourneyVisitDoc,
} from './service';
import type {
  JourneyActivity,
  JourneyFilters,
  JourneyPerson,
  JourneyPlace,
  JourneyVisit,
} from './types';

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

// =============================================================================
// Phase 2 Tests: Places & Visit History
// =============================================================================

const SAMPLE_PLACES: JourneyPlace[] = [
  {
    id: 'place-court-1',
    name: 'First Labour Court, Dhaka',
    type: 'court',
    address: 'Kakrail, Dhaka',
    instructions: '3rd Floor, Room 304',
    notes: 'Bring 2 copies',
  },
  {
    id: 'place-dife-1',
    name: 'DIFE Regional Office',
    type: 'labour_office',
    address: '196 Shahid Syed Nazrul Islam Sarani',
  },
];

const SAMPLE_VISITS: JourneyVisit[] = [
  {
    id: 'visit-1',
    placeId: 'place-court-1',
    placeName: 'First Labour Court, Dhaka',
    activityId: 'act-today-1',
    visitDate: '2026-05-10',
    visitTime: '10:15',
    personMet: 'Adv. Rahman',
    personRole: 'Legal Aid Counsel',
    purpose: 'File plaint',
    discussion: 'Accepted filing and issued case number.',
    documentsSubmitted: ['Plaint copy', 'Salary slips'],
    documentsReceived: ['Receiving slip #12'],
    nextAction: 'Collect certified summons copy next week',
    outcome: 'completed',
  },
  {
    id: 'visit-2',
    placeId: 'place-deleted-99',
    placeName: 'Second Labour Court, Dhaka',
    visitDate: '2026-04-22',
    personMet: 'Bench Clerk',
    discussion: 'Judge on leave, new date set.',
    documentsSubmitted: [],
    documentsReceived: [],
    outcome: 'rescheduled',
  },
  {
    id: 'visit-3',
    placeName: 'First Labour Court, Dhaka',
    visitDate: '2026-05-02',
    visitTime: '14:00',
    purpose: 'Inquiry',
    documentsSubmitted: [],
    documentsReceived: [],
    outcome: 'partial',
  },
];

test('sanitizeDocumentList trims blanks, enforces max 20 items and 200-char item limit', () => {
  const input = [
    '  NID copy  ',
    '   ',
    42,
    'A'.repeat(250),
    ...Array.from({ length: 25 }, (_, i) => `Doc ${i + 1}`),
  ];
  const result = sanitizeDocumentList(input);
  assert.equal(result.length, 20);
  assert.equal(result[0], 'NID copy');
  assert.equal(result[1].length, 200);
});

test('validatePlaceInput validates required name and type', () => {
  const bad = validatePlaceInput({ name: '   ', type: 'court' }, 'en');
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.name);

  const ok = validatePlaceInput(
    {
      name: '  DIFE Office  ',
      type: 'labour_office',
      address: '  Dhaka  ',
      instructions: '  Room 12  ',
      notes: '',
    },
    'bn'
  );
  assert.equal(ok.valid, true);
  assert.equal(ok.normalized?.name, 'DIFE Office');
  assert.equal(ok.normalized?.address, 'Dhaka');
  assert.equal(ok.normalized?.instructions, 'Room 12');
  assert.equal(ok.normalized?.notes, undefined);
});

test('validateVisitInput requires placeName and valid visitDate and normalizes optional fields', () => {
  const bad = validateVisitInput(
    {
      placeName: ' ',
      visitDate: '2026-99-99',
      visitTime: '99:00',
      outcome: 'completed',
    },
    'en'
  );
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.placeName);
  assert.ok(bad.errors.visitDate);
  assert.ok(bad.errors.visitTime);

  const ok = validateVisitInput(
    {
      placeId: 'place-court-1',
      placeName: '  First Labour Court  ',
      activityId: 'act-1',
      visitDate: '2026-05-10',
      visitTime: '09:45',
      personMet: '  Officer A ',
      documentsSubmitted: ['  Plaint ', ''],
      documentsReceived: ['Receipt #1'],
      nextAction: '  Submit rejoinder  ',
      outcome: 'partial',
    },
    'en'
  );
  assert.equal(ok.valid, true);
  assert.equal(ok.normalized?.placeName, 'First Labour Court');
  assert.deepEqual(ok.normalized?.documentsSubmitted, ['Plaint']);
  assert.deepEqual(ok.normalized?.documentsReceived, ['Receipt #1']);
  assert.equal(ok.normalized?.nextAction, 'Submit rejoinder');
});

test('filterPlaces, filterVisits, groupVisitsByMonth, and getVisitsForPlace work accurately', () => {
  const labourPlaces = filterPlaces(SAMPLE_PLACES, {
    searchQuery: '196 shahid',
    type: 'labour_office',
  });
  assert.deepEqual(
    labourPlaces.map((p) => p.id),
    ['place-dife-1']
  );

  // Visits preserved even when referenced placeId no longer exists in places list
  const deletedPlaceVisits = filterVisits(SAMPLE_VISITS, {
    searchQuery: '',
    placeFilter: 'name:Second Labour Court, Dhaka',
    outcome: 'all',
    dateFrom: '',
    dateTo: '',
  });
  assert.deepEqual(
    deletedPlaceVisits.map((v) => v.id),
    ['visit-2']
  );

  const grouped = groupVisitsByMonth(SAMPLE_VISITS);
  assert.deepEqual(
    grouped.map((g) => g.monthKey),
    ['2026-05', '2026-04']
  );
  assert.deepEqual(
    grouped[0].visits.map((v) => v.id),
    ['visit-1', 'visit-3']
  );

  // Matches both linked placeId and unlinked snapshot matching placeName
  const courtVisits = getVisitsForPlace(SAMPLE_VISITS, SAMPLE_PLACES[0]);
  assert.deepEqual(
    courtVisits.map((v) => v.id),
    ['visit-1', 'visit-3']
  );
});

test('buildPrefillActivityFromVisit creates follow_up activity prefill safely', () => {
  const prefill = buildPrefillActivityFromVisit(
    {
      placeName: 'First Labour Court, Dhaka',
      nextAction: 'Collect certified summons copy next week',
      visitDate: '2026-05-10',
    },
    '2026-05-12'
  );
  assert.equal(prefill.type, 'follow_up');
  assert.equal(prefill.title, 'Collect certified summons copy next week');
  assert.equal(prefill.date, '2026-05-12');
  assert.equal(prefill.locationName, 'First Labour Court, Dhaka');
  assert.equal(prefill.status, 'planned');
});

test('place and visit service payload builders & mappers sanitize fields and delete cleared optionals', () => {
  const placePayload = buildCreatePlacePayload({
    name: '  Legal Aid Office ',
    type: 'legal_aid',
    address: '  ',
    instructions: 'Ground floor',
  });
  assert.equal(placePayload.name, 'Legal Aid Office');
  assert.equal('address' in placePayload, false);
  assert.equal(placePayload.instructions, 'Ground floor');

  const placeUpdate = buildUpdatePlacePayload({ address: '' });
  assert.ok('address' in placeUpdate);

  const mappedPlace = mapJourneyPlaceDoc('p-1', {
    name: 'Some Court',
    type: 'unknown_type',
  });
  assert.equal(mappedPlace.type, 'other');

  const visitPayload = buildCreateVisitPayload({
    placeName: 'DIFE Office',
    visitDate: '2026-05-11',
    personMet: '',
    documentsSubmitted: ['Application'],
    outcome: 'not_met',
  });
  assert.equal('personMet' in visitPayload, false);
  assert.deepEqual(visitPayload.documentsSubmitted, ['Application']);
  assert.deepEqual(visitPayload.documentsReceived, []);

  const visitUpdate = buildUpdateVisitPayload({
    placeId: '',
    nextAction: '',
    outcome: 'completed',
  });
  assert.ok('placeId' in visitUpdate);
  assert.ok('nextAction' in visitUpdate);
  assert.equal(visitUpdate.outcome, 'completed');

  const mappedVisit = mapJourneyVisitDoc('v-1', {
    placeName: 'Court',
    visitDate: '2026-05-10',
    outcome: 'weird',
    documentsSubmitted: ['Copy 1', ''],
  });
  assert.equal(mappedVisit.outcome, 'completed');
  assert.deepEqual(mappedVisit.documentsSubmitted, ['Copy 1']);
  assert.deepEqual(mappedVisit.documentsReceived, []);
});

// =============================================================================
// Phase 3 Tests: People (Contacts) & Meeting History
// =============================================================================

const SAMPLE_PEOPLE: JourneyPerson[] = [
  {
    id: 'person-rahman',
    name: 'Adv. Rahman',
    role: 'Legal Aid Counsel',
    relation: 'legal_aid',
    placeId: 'place-court-1',
    placeName: 'First Labour Court, Dhaka',
    phone: '+880 1711-000111',
    email: 'rahman@legalaid.org.bd',
    notes: 'Handles unpaid wage cases on Mondays.',
  },
  {
    id: 'person-karim',
    name: 'Md. Karim',
    role: 'Labour Inspector',
    relation: 'official',
    placeId: 'place-dife-1',
    placeName: 'DIFE Regional Office',
  },
  {
    id: 'person-anika',
    name: 'Anika Chowdhury',
    role: 'HR Manager',
    relation: 'employer_side',
    notes: 'Employer representative at conciliation.',
  },
];

const SAMPLE_PERSON_VISITS: JourneyVisit[] = [
  {
    id: 'pv-1',
    placeId: 'place-court-1',
    placeName: 'First Labour Court, Dhaka',
    visitDate: '2026-05-01',
    visitTime: '11:00',
    personId: 'person-rahman',
    personMet: 'Adv. Rahman',
    personRole: 'Legal Aid Counsel',
    documentsSubmitted: [],
    documentsReceived: [],
    outcome: 'partial',
  },
  {
    id: 'pv-2',
    placeId: 'place-court-1',
    placeName: 'First Labour Court, Dhaka',
    visitDate: '2026-05-12',
    visitTime: '10:00',
    personId: 'person-rahman',
    personMet: 'Adv. Rahman',
    personRole: 'Legal Aid Counsel',
    documentsSubmitted: ['Salary slip'],
    documentsReceived: ['Case receipt'],
    outcome: 'completed',
  },
  {
    id: 'pv-3',
    placeId: 'place-court-1',
    placeName: 'First Labour Court, Dhaka',
    visitDate: '2026-05-15',
    personMet: 'Adv. Rahman', // unlinked legacy visit without personId
    documentsSubmitted: [],
    documentsReceived: [],
    outcome: 'completed',
  },
  {
    id: 'pv-4',
    placeId: 'place-dife-1',
    placeName: 'DIFE Regional Office',
    visitDate: '2026-05-08',
    personId: 'person-karim',
    personMet: 'Md. Karim',
    documentsSubmitted: [],
    documentsReceived: [],
    outcome: 'rescheduled',
  },
];

test('validatePersonInput validates name, relation, email and omits blank optionals', () => {
  const invalid = validatePersonInput(
    {
      name: '   ',
      relation: 'invalid_rel' as JourneyPerson['relation'],
      email: 'not-an-email',
    },
    'bn'
  );
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.name);
  assert.ok(invalid.errors.relation);
  assert.ok(invalid.errors.email);

  const valid = validatePersonInput(
    {
      name: '  Adv. Farhana  ',
      role: '  Panel Lawyer ',
      relation: 'lawyer',
      placeId: 'place-court-1',
      placeName: '  First Labour Court  ',
      phone: '  +880 1811 223344 ',
      email: '  farhana@example.com  ',
      notes: '   ',
    },
    'en'
  );
  assert.equal(valid.valid, true);
  assert.equal(valid.normalized?.name, 'Adv. Farhana');
  assert.equal(valid.normalized?.role, 'Panel Lawyer');
  assert.equal(valid.normalized?.relation, 'lawyer');
  assert.equal(valid.normalized?.placeId, 'place-court-1');
  assert.equal(valid.normalized?.placeName, 'First Labour Court');
  assert.equal(valid.normalized?.phone, '+880 1811 223344');
  assert.equal(valid.normalized?.email, 'farhana@example.com');
  assert.equal('notes' in (valid.normalized ?? {}), false);
});

test('validateVisitInput supports optional personId and stays backward-compatible without it', () => {
  const withPerson = validateVisitInput(
    {
      placeName: 'First Labour Court',
      visitDate: '2026-05-12',
      personId: '  person-rahman ',
      personMet: '  Adv. Rahman ',
      outcome: 'completed',
    },
    'en'
  );
  assert.equal(withPerson.valid, true);
  assert.equal(withPerson.normalized?.personId, 'person-rahman');
  assert.equal(withPerson.normalized?.personMet, 'Adv. Rahman');

  const withoutPerson = validateVisitInput(
    {
      placeName: 'DIFE Office',
      visitDate: '2026-05-12',
      personId: 'invalid id with spaces',
      outcome: 'partial',
    },
    'en'
  );
  assert.equal(withoutPerson.valid, true);
  assert.equal('personId' in (withoutPerson.normalized ?? {}), false);
});

test('filterPeople, getVisitsForPerson, getPeopleForPlace, isPersonNameAlreadySaved, and sanitizePhoneForHref work accurately', () => {
  const officialResults = filterPeople(SAMPLE_PEOPLE, {
    searchQuery: 'dife',
    relation: 'official',
  });
  assert.deepEqual(
    officialResults.map((p) => p.id),
    ['person-karim']
  );

  const allSorted = filterPeople(SAMPLE_PEOPLE, {
    searchQuery: '',
    relation: 'all',
  });
  assert.deepEqual(
    allSorted.map((p) => p.id),
    ['person-rahman', 'person-anika', 'person-karim']
  );

  // Only visits linked by personId, newest-first
  const rahmanVisits = getVisitsForPerson(SAMPLE_PERSON_VISITS, 'person-rahman');
  assert.deepEqual(
    rahmanVisits.map((v) => v.id),
    ['pv-2', 'pv-1']
  );
  assert.deepEqual(getVisitsForPerson(SAMPLE_PERSON_VISITS, '   '), []);

  // Only people linked to the specified place
  const courtPeople = getPeopleForPlace(SAMPLE_PEOPLE, 'place-court-1');
  assert.deepEqual(
    courtPeople.map((p) => p.id),
    ['person-rahman']
  );
  assert.deepEqual(getPeopleForPlace(SAMPLE_PEOPLE, ''), []);

  assert.equal(isPersonNameAlreadySaved(SAMPLE_PEOPLE, '  adv. rahman '), true);
  assert.equal(isPersonNameAlreadySaved(SAMPLE_PEOPLE, 'New Clerk'), false);

  assert.equal(sanitizePhoneForHref('+880 1711-000111'), '+8801711000111');
  assert.equal(sanitizePhoneForHref('01812 345 678'), '01812345678');
});

test('person and visit personId service payload builders & mappers omit blanks, deleteField on clear, and map safely', () => {
  const createPersonPayload = buildCreatePersonPayload({
    name: '  Adv. Selim ',
    role: ' ',
    relation: 'lawyer',
    placeId: 'place-court-1',
    placeName: 'First Labour Court',
    phone: '',
    email: 'selim@example.com',
    notes: '',
  });
  assert.equal(createPersonPayload.name, 'Adv. Selim');
  assert.equal('role' in createPersonPayload, false);
  assert.equal('phone' in createPersonPayload, false);
  assert.equal('notes' in createPersonPayload, false);
  assert.equal(createPersonPayload.placeId, 'place-court-1');
  assert.ok('createdAt' in createPersonPayload);
  assert.ok('updatedAt' in createPersonPayload);

  const updatePersonPayload = buildUpdatePersonPayload({
    name: 'Adv. Selim Hossain',
    placeId: '',
    placeName: '',
    email: '',
    notes: 'Updated notes',
  });
  assert.equal(updatePersonPayload.name, 'Adv. Selim Hossain');
  assert.ok('placeId' in updatePersonPayload); // deleteField()
  assert.ok('placeName' in updatePersonPayload); // deleteField()
  assert.ok('email' in updatePersonPayload); // deleteField()
  assert.equal(updatePersonPayload.notes, 'Updated notes');

  assert.throws(() => buildUpdatePersonPayload({ name: '  ' }));
  assert.throws(() => buildUpdatePersonPayload({ email: 'bad-email' }));
  assert.throws(() => buildUpdatePersonPayload({ placeId: 'bad id' }));

  const mappedPerson = mapJourneyPersonDoc('per-1', {
    name: 'Inspector',
    relation: 'unknown_relation',
    phone: '  ',
    email: 'insp@dife.gov.bd',
  });
  assert.equal(mappedPerson.id, 'per-1');
  assert.equal(mappedPerson.relation, 'other');
  assert.equal('phone' in mappedPerson, false);
  assert.equal(mappedPerson.email, 'insp@dife.gov.bd');

  const visitWithPersonPayload = buildCreateVisitPayload({
    placeName: 'First Labour Court',
    visitDate: '2026-05-14',
    personId: 'person-rahman',
    personMet: 'Adv. Rahman',
    outcome: 'completed',
  });
  assert.equal(visitWithPersonPayload.personId, 'person-rahman');

  const visitWithoutPersonPayload = buildCreateVisitPayload({
    placeName: 'First Labour Court',
    visitDate: '2026-05-14',
    personId: '',
    outcome: 'completed',
  });
  assert.equal('personId' in visitWithoutPersonPayload, false);

  const visitClearPersonUpdate = buildUpdateVisitPayload({
    personId: '',
  });
  assert.ok('personId' in visitClearPersonUpdate); // deleteField()

  const mappedVisitWithPerson = mapJourneyVisitDoc('v-p1', {
    placeName: 'Court',
    visitDate: '2026-05-14',
    personId: 'person-rahman',
    outcome: 'completed',
  });
  assert.equal(mappedVisitWithPerson.personId, 'person-rahman');

  const mappedLegacyVisit = mapJourneyVisitDoc('v-legacy', {
    placeName: 'Court',
    visitDate: '2026-05-14',
    outcome: 'completed',
  });
  assert.equal('personId' in mappedLegacyVisit, false);
});


