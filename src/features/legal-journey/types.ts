export type JourneyActivityType =
  | 'hearing'
  | 'office_visit'
  | 'meeting'
  | 'submission'
  | 'follow_up'
  | 'deadline'
  | 'other';

export type JourneyPriority = 'low' | 'medium' | 'high';

export type JourneyStatus =
  | 'planned'
  | 'in_progress'
  | 'done'
  | 'missed'
  | 'cancelled';

export type ReminderOffset = 'atTime' | '1h' | '1d' | '2d';

export interface JourneyActivity {
  id: string;
  title: string;
  description: string;
  type: JourneyActivityType;
  isGoal: boolean;
  date: string; // YYYY-MM-DD
  time?: string; // HH:mm
  reminderOffset?: ReminderOffset;
  locationName?: string;
  locationAddress?: string;
  visitPurpose?: string;
  instructions?: string;
  priority: JourneyPriority;
  status: JourneyStatus;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateJourneyActivityInput {
  title: string;
  description?: string;
  type: JourneyActivityType;
  isGoal: boolean;
  date: string;
  time?: string;
  reminderOffset?: ReminderOffset;
  locationName?: string;
  locationAddress?: string;
  visitPurpose?: string;
  instructions?: string;
  priority: JourneyPriority;
  status?: JourneyStatus;
}

export type UpdateJourneyActivityInput = Omit<
  Partial<CreateJourneyActivityInput>,
  'reminderOffset'
> & {
  reminderOffset?: ReminderOffset | null;
};

export interface JourneyFilters {
  searchQuery: string;
  status: JourneyStatus | 'all';
  type: JourneyActivityType | 'all';
  priority: JourneyPriority | 'all';
  goalsOnly: boolean;
}

export interface JourneyDashboardCounts {
  today: number;
  upcoming: number;
  overdue: number;
  done: number;
}

export type TimelineSectionKey = 'past' | 'today' | 'upcoming';

export interface JourneyDateGroup {
  date: string;
  activities: JourneyActivity[];
}

export interface JourneyTimelineSections {
  past: JourneyDateGroup[];
  today: JourneyDateGroup[];
  upcoming: JourneyDateGroup[];
}

export const JOURNEY_ACTIVITY_TYPES: readonly JourneyActivityType[] = [
  'hearing',
  'office_visit',
  'meeting',
  'submission',
  'follow_up',
  'deadline',
  'other',
] as const;

export const JOURNEY_PRIORITIES: readonly JourneyPriority[] = [
  'low',
  'medium',
  'high',
] as const;

export const JOURNEY_STATUSES: readonly JourneyStatus[] = [
  'planned',
  'in_progress',
  'done',
  'missed',
  'cancelled',
] as const;

export const JOURNEY_REMINDER_OFFSETS: readonly ReminderOffset[] = [
  'atTime',
  '1h',
  '1d',
  '2d',
] as const;

export type JourneyTab =
  | 'dashboard'
  | 'timeline'
  | 'overview'
  | 'places'
  | 'visits'
  | 'people';

export type JourneyPlaceType =
  | 'court'
  | 'labour_office'
  | 'government_office'
  | 'legal_aid'
  | 'police_station'
  | 'other';

export const JOURNEY_PLACE_TYPES: readonly JourneyPlaceType[] = [
  'court',
  'labour_office',
  'government_office',
  'legal_aid',
  'police_station',
  'other',
] as const;

export interface JourneyPlace {
  id: string;
  name: string;
  type: JourneyPlaceType;
  address?: string;
  instructions?: string;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateJourneyPlaceInput {
  name: string;
  type: JourneyPlaceType;
  address?: string;
  instructions?: string;
  notes?: string;
}

export type UpdateJourneyPlaceInput = Partial<CreateJourneyPlaceInput>;

export interface JourneyPlaceFilters {
  searchQuery: string;
  type: JourneyPlaceType | 'all';
}

export type JourneyVisitOutcome =
  | 'completed'
  | 'partial'
  | 'rescheduled'
  | 'not_met';

export const JOURNEY_VISIT_OUTCOMES: readonly JourneyVisitOutcome[] = [
  'completed',
  'partial',
  'rescheduled',
  'not_met',
] as const;

export interface JourneyVisit {
  id: string;
  placeId?: string;
  placeName: string;
  activityId?: string;
  visitDate: string; // YYYY-MM-DD
  visitTime?: string; // HH:mm
  personId?: string;
  personMet?: string;
  personRole?: string;
  purpose?: string;
  discussion?: string;
  documentsSubmitted: string[];
  documentsReceived: string[];
  nextAction?: string;
  outcome: JourneyVisitOutcome;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateJourneyVisitInput {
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
  documentsSubmitted?: string[];
  documentsReceived?: string[];
  nextAction?: string;
  outcome: JourneyVisitOutcome;
}

export type UpdateJourneyVisitInput = Partial<CreateJourneyVisitInput>;

export interface JourneyVisitFilters {
  searchQuery: string;
  placeFilter: string; // 'all' | 'id:<placeId>' | 'name:<placeName>'
  outcome: JourneyVisitOutcome | 'all';
  dateFrom: string;
  dateTo: string;
}

export interface JourneyVisitMonthGroup {
  monthKey: string; // YYYY-MM
  visits: JourneyVisit[];
}

export type JourneyPersonRelation =
  | 'official'
  | 'lawyer'
  | 'employer_side'
  | 'colleague'
  | 'legal_aid'
  | 'other';

export const JOURNEY_PERSON_RELATIONS: readonly JourneyPersonRelation[] = [
  'official',
  'lawyer',
  'employer_side',
  'colleague',
  'legal_aid',
  'other',
] as const;

export interface JourneyPerson {
  id: string;
  name: string;
  role?: string;
  relation: JourneyPersonRelation;
  placeId?: string;
  placeName?: string;
  phone?: string;
  email?: string;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateJourneyPersonInput {
  name: string;
  role?: string;
  relation: JourneyPersonRelation;
  placeId?: string;
  placeName?: string;
  phone?: string;
  email?: string;
  notes?: string;
}

export type UpdateJourneyPersonInput = Partial<CreateJourneyPersonInput>;

export interface JourneyPersonFilters {
  searchQuery: string;
  relation: JourneyPersonRelation | 'all';
}
