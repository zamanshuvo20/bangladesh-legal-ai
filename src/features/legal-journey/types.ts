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

export interface JourneyActivity {
  id: string;
  title: string;
  description: string;
  type: JourneyActivityType;
  isGoal: boolean;
  date: string; // YYYY-MM-DD
  time?: string; // HH:mm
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
  locationName?: string;
  locationAddress?: string;
  visitPurpose?: string;
  instructions?: string;
  priority: JourneyPriority;
  status?: JourneyStatus;
}

export type UpdateJourneyActivityInput = Partial<CreateJourneyActivityInput>;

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
