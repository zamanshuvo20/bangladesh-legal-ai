import type { Language } from '../../types/legal';
import type {
  JourneyActivityType,
  JourneyPriority,
  JourneyStatus,
  TimelineSectionKey,
} from './types';

export interface JourneyCopy {
  pageTitle: string;
  pageSubtitle: string;
  addActivity: string;
  addFirstActivity: string;
  signInTitle: string;
  signInSubtitle: string;
  signInGoogle: string;
  signInEmailTab: string;
  registerTab: string;
  emailLabel: string;
  passwordLabel: string;
  displayNameLabel: string;
  signInSubmit: string;
  registerSubmit: string;
  signInDivider: string;
  stats: {
    today: string;
    upcoming: string;
    overdue: string;
    done: string;
  };
  filters: {
    searchPlaceholder: string;
    searchLabel: string;
    statusLabel: string;
    typeLabel: string;
    priorityLabel: string;
    allStatuses: string;
    allTypes: string;
    allPriorities: string;
    goalsOnly: string;
    clearFilters: string;
  };
  sections: Record<TimelineSectionKey, string>;
  badges: {
    goal: string;
    activity: string;
    overdue: string;
  };
  types: Record<JourneyActivityType, string>;
  priorities: Record<JourneyPriority, string>;
  statuses: Record<JourneyStatus, string>;
  form: {
    createTitle: string;
    editTitle: string;
    titleLabel: string;
    titlePlaceholder: string;
    kindLabel: string;
    kindActivity: string;
    kindGoal: string;
    typeLabel: string;
    dateLabel: string;
    timeLabel: string;
    priorityLabel: string;
    statusLabel: string;
    locationNameLabel: string;
    locationNamePlaceholder: string;
    locationAddressLabel: string;
    locationAddressPlaceholder: string;
    visitPurposeLabel: string;
    visitPurposePlaceholder: string;
    instructionsLabel: string;
    instructionsPlaceholder: string;
    descriptionLabel: string;
    descriptionPlaceholder: string;
    saveCreate: string;
    saveEdit: string;
    saving: string;
    cancel: string;
    requiredMark: string;
  };
  detail: {
    close: string;
    edit: string;
    delete: string;
    quickStatusTitle: string;
    markDone: string;
    markInProgress: string;
    markMissed: string;
    markCancelled: string;
    dateAndTime: string;
    location: string;
    purpose: string;
    instructions: string;
    description: string;
    noTimeSet: string;
    noDescription: string;
    deleteConfirmTitle: string;
    deleteConfirmBody: string;
    confirmDelete: string;
    deleting: string;
    cancelDelete: string;
  };
  empty: {
    noActivitiesTitle: string;
    noActivitiesBody: string;
    noMatchesTitle: string;
    noMatchesBody: string;
  };
  states: {
    loading: string;
    errorTitle: string;
    dismiss: string;
  };
  tabs: {
    dashboard: string;
    timeline: string;
    overview: string;
    places: string;
    visits: string;
    people: string;
  };
  placeTypes: Record<import('./types').JourneyPlaceType, string>;
  visitOutcomes: Record<import('./types').JourneyVisitOutcome, string>;
  personRelations: Record<import('./types').JourneyPersonRelation, string>;
  places: {
    addPlace: string;
    addFirstPlace: string;
    searchPlaceholder: string;
    allTypes: string;
    visitsCountLabel: string;
    emptyTitle: string;
    emptyBody: string;
    noMatchesTitle: string;
    noMatchesBody: string;
    loading: string;
    formCreateTitle: string;
    formEditTitle: string;
    nameLabel: string;
    namePlaceholder: string;
    typeLabel: string;
    addressLabel: string;
    addressPlaceholder: string;
    instructionsLabel: string;
    instructionsPlaceholder: string;
    notesLabel: string;
    notesPlaceholder: string;
    saveCreate: string;
    saveEdit: string;
    detailAddress: string;
    detailInstructions: string;
    detailNotes: string;
    detailVisitsHeading: string;
    detailNoVisits: string;
    recordVisitHere: string;
    deleteConfirmTitle: string;
    deleteConfirmBody: string;
    confirmDelete: string;
    savedPlacePickerLabel: string;
    manualLocationOption: string;
    savedPlaceHint: string;
  };
  visits: {
    recordVisit: string;
    recordFirstVisit: string;
    searchPlaceholder: string;
    allPlaces: string;
    allOutcomes: string;
    dateFromLabel: string;
    dateToLabel: string;
    emptyTitle: string;
    emptyBody: string;
    noMatchesTitle: string;
    noMatchesBody: string;
    loading: string;
    formCreateTitle: string;
    formEditTitle: string;
    placePickerLabel: string;
    useNewPlaceOption: string;
    placeNameLabel: string;
    placeNamePlaceholder: string;
    visitDateLabel: string;
    visitTimeLabel: string;
    outcomeLabel: string;
    personMetLabel: string;
    personMetPlaceholder: string;
    personRoleLabel: string;
    personRolePlaceholder: string;
    purposeLabel: string;
    purposePlaceholder: string;
    discussionLabel: string;
    discussionPlaceholder: string;
    docsSubmittedLabel: string;
    docsSubmittedPlaceholder: string;
    docsReceivedLabel: string;
    docsReceivedPlaceholder: string;
    addDocItem: string;
    removeDocItem: string;
    docMaxLimitReached: string;
    nextActionLabel: string;
    nextActionPlaceholder: string;
    saveCreate: string;
    saveEdit: string;
    detailTitle: string;
    detailPersonMet: string;
    detailPurpose: string;
    detailDiscussion: string;
    detailNoDiscussion: string;
    detailDocsSubmitted: string;
    detailDocsReceived: string;
    detailNoDocs: string;
    detailNextAction: string;
    detailLinkedActivity: string;
    createFollowUp: string;
    deleteConfirmTitle: string;
    deleteConfirmBody: string;
    confirmDelete: string;
    postSaveTitle: string;
    postSaveSubtitle: string;
    markActivityDoneQuestion: string;
    markActivityDoneYes: string;
    markActivityDoneDoneLabel: string;
    createFollowUpFromNextAction: string;
    postSaveClose: string;
  };
  people: {
    addPerson: string;
    addFirstPerson: string;
    searchPlaceholder: string;
    allRelations: string;
    meetingsCountLabel: string;
    emptyTitle: string;
    emptyBody: string;
    noMatchesTitle: string;
    noMatchesBody: string;
    loading: string;
    formCreateTitle: string;
    formEditTitle: string;
    nameLabel: string;
    namePlaceholder: string;
    relationLabel: string;
    roleLabel: string;
    rolePlaceholder: string;
    placePickerLabel: string;
    noLinkedPlaceOption: string;
    customPlaceNameLabel: string;
    customPlaceNamePlaceholder: string;
    phoneLabel: string;
    phonePlaceholder: string;
    emailLabel: string;
    emailPlaceholder: string;
    notesLabel: string;
    notesPlaceholder: string;
    saveCreate: string;
    saveEdit: string;
    callAction: string;
    emailAction: string;
    detailRole: string;
    detailLinkedPlace: string;
    detailPhone: string;
    detailEmail: string;
    detailNotes: string;
    detailMeetingsHeading: string;
    detailNoMeetings: string;
    recordVisitWithPerson: string;
    deleteConfirmTitle: string;
    deleteConfirmBody: string;
    confirmDelete: string;
    placePeopleHeading: string;
    placeNoPeople: string;
    visitPersonPickerLabel: string;
    visitTypeNameOption: string;
    savePersonToContacts: string;
    savedPersonLinkedHint: string;
  };
  dashboard: {
    greeting: string;
    todayDatePrefix: string;
    quickActionsLabel: string;
    needsAttentionTitle: string;
    needsAttentionSubtitle: string;
    allCaughtUp: string;
    markDoneAction: string;
    openAction: string;
    todayTitle: string;
    todayEmpty: string;
    next7DaysTitle: string;
    next7DaysEmpty: string;
    nextCriticalTitle: string;
    nextCriticalEmpty: string;
    recentVisitsTitle: string;
    recentVisitsEmpty: string;
    viewVisitHistory: string;
    pendingNextActionsTitle: string;
    pendingNextActionsEmpty: string;
    createFollowUpAction: string;
    fromVisitOn: string;
    startJourneyTitle: string;
    startJourneyBody: string;
    countdownToday: string;
    countdownTomorrow: string;
    countdownInDaysPrefix: string;
    countdownInDaysSuffix: string;
  };
  overview: {
    title: string;
    subtitle: string;
    thisWeek: string;
    thisMonth: string;
    previousPeriod: string;
    nextPeriod: string;
    todayButton: string;
    weekStartsNote: string;
    summaryTotalActivities: string;
    summaryCompleted: string;
    summaryPending: string;
    summaryMissed: string;
    summaryCancelled: string;
    summaryCompletionRate: string;
    summaryVisits: string;
    summaryDistinctPlaces: string;
    summaryPeopleMet: string;
    completionProgressLabel: string;
    dailyChartTitle: string;
    dailyChartSubtitle: string;
    breakdownByType: string;
    breakdownByOutcome: string;
    topPlacesTitle: string;
    topPeopleTitle: string;
    completedListTitle: string;
    pendingListTitle: string;
    upcomingListTitle: string;
    visitedLocationsTitle: string;
    noItemsInList: string;
    emptyPeriodTitle: string;
    emptyPeriodBody: string;
    visitsUnit: string;
    activitiesUnit: string;
  };
  reminders: {
    fieldLabel: string;
    noReminderOption: string;
    options: Record<import('./types').ReminderOffset, string>;
    badgeLabels: Record<import('./types').ReminderOffset, string>;
    defaultTimeHelper: string;
    bannerTitle: string;
    bannerAriaLabel: string;
    dueSoonLabel: string;
    dueNowLabel: string;
    overdueByPrefix: string;
    overdueBySuffix: string;
    dayShort: string;
    daysShort: string;
    hourShort: string;
    hoursShort: string;
    minuteShort: string;
    minutesShort: string;
    openAction: string;
    markDoneAction: string;
    snoozeAction: string;
    dismissAction: string;
    snoozeDialogTitle: string;
    snooze1Hour: string;
    snoozeTomorrow9Am: string;
    snoozeCancel: string;
    showMorePrefix: string;
    showMoreSuffix: string;
    showLess: string;
    dhakaTimeSuffix: string;
  };
}

export const JOURNEY_COPY: Record<Language, JourneyCopy> = {
  en: {
    pageTitle: 'My Legal Journey',
    pageSubtitle:
      'Track your hearings, office visits, submissions, deadlines, and personal legal goals in one private timeline.',
    addActivity: 'Add Activity',
    addFirstActivity: 'Add your first activity',
    signInTitle: 'Please sign in to access My Legal Journey',
    signInSubtitle:
      'Your hearings, office visits, deadlines, and goals are stored privately under your personal account. Sign in to view and manage your timeline.',
    signInGoogle: 'Continue with Google',
    signInEmailTab: 'Sign In',
    registerTab: 'Create Account',
    emailLabel: 'Email Address',
    passwordLabel: 'Password',
    displayNameLabel: 'Full Name (Optional)',
    signInSubmit: 'Sign In with Email',
    registerSubmit: 'Create Free Account',
    signInDivider: 'Or use email and password',
    stats: {
      today: 'Today',
      upcoming: 'Upcoming',
      overdue: 'Overdue',
      done: 'Done',
    },
    filters: {
      searchPlaceholder: 'Search by title...',
      searchLabel: 'Search activities by title',
      statusLabel: 'Status',
      typeLabel: 'Type',
      priorityLabel: 'Priority',
      allStatuses: 'All statuses',
      allTypes: 'All types',
      allPriorities: 'All priorities',
      goalsOnly: 'Goals only',
      clearFilters: 'Reset filters',
    },
    sections: {
      past: 'Past',
      today: 'Today',
      upcoming: 'Upcoming',
    },
    badges: {
      goal: 'Goal',
      activity: 'Activity',
      overdue: 'Overdue',
    },
    types: {
      hearing: 'Hearing',
      office_visit: 'Office Visit',
      meeting: 'Meeting',
      submission: 'Submission',
      follow_up: 'Follow-up',
      deadline: 'Deadline',
      other: 'Other',
    },
    priorities: {
      low: 'Low priority',
      medium: 'Medium priority',
      high: 'High priority',
    },
    statuses: {
      planned: 'Planned',
      in_progress: 'In progress',
      done: 'Done',
      missed: 'Missed',
      cancelled: 'Cancelled',
    },
    form: {
      createTitle: 'Add Activity or Goal',
      editTitle: 'Edit Activity or Goal',
      titleLabel: 'Title',
      titlePlaceholder: 'e.g., Submit wage complaint at DIFE office',
      kindLabel: 'Entry Kind',
      kindActivity: 'Scheduled Activity',
      kindGoal: 'Future Goal',
      typeLabel: 'Activity Type',
      dateLabel: 'Date',
      timeLabel: 'Time (optional)',
      priorityLabel: 'Priority',
      statusLabel: 'Status',
      locationNameLabel: 'Location Name (optional)',
      locationNamePlaceholder: 'e.g., DIFE Regional Office, Dhaka',
      locationAddressLabel: 'Location Address (optional)',
      locationAddressPlaceholder: 'e.g., 196 Shahid Syed Nazrul Islam Sarani',
      visitPurposeLabel: 'Visit Purpose (optional)',
      visitPurposePlaceholder: 'e.g., File unpaid wages inspection request',
      instructionsLabel: 'Preparation / Instructions (optional)',
      instructionsPlaceholder:
        'e.g., Bring NID copy, employment ID, and salary slips',
      descriptionLabel: 'Notes / Description (optional)',
      descriptionPlaceholder: 'Add key details or reminders for this step...',
      saveCreate: 'Save Activity',
      saveEdit: 'Update Activity',
      saving: 'Saving...',
      cancel: 'Cancel',
      requiredMark: 'Required',
    },
    detail: {
      close: 'Close details',
      edit: 'Edit',
      delete: 'Delete',
      quickStatusTitle: 'Quick Status Update',
      markDone: 'Mark done',
      markInProgress: 'In progress',
      markMissed: 'Missed',
      markCancelled: 'Cancel',
      dateAndTime: 'Date & Time',
      location: 'Location',
      purpose: 'Visit Purpose',
      instructions: 'Instructions & Preparation',
      description: 'Description',
      noTimeSet: 'All day / no time set',
      noDescription: 'No additional notes recorded.',
      deleteConfirmTitle: 'Delete this activity?',
      deleteConfirmBody:
        'This permanently removes this entry from your legal journey timeline.',
      confirmDelete: 'Yes, Delete',
      deleting: 'Deleting...',
      cancelDelete: 'Keep Entry',
    },
    empty: {
      noActivitiesTitle: 'Your legal journey timeline is empty',
      noActivitiesBody:
        'Start organizing hearings, DIFE or legal aid visits, filing deadlines, and personal goals so you never miss an important step.',
      noMatchesTitle: 'No matching activities found',
      noMatchesBody:
        'Try adjusting your search or filter selections, or add a new activity.',
    },
    states: {
      loading: 'Loading your legal journey...',
      errorTitle: 'Could not sync your legal journey',
      dismiss: 'Dismiss',
    },
    tabs: {
      dashboard: 'Dashboard',
      timeline: 'Timeline',
      overview: 'Overview',
      places: 'Places',
      visits: 'Visit History',
      people: 'People',
    },
    placeTypes: {
      court: 'Court',
      labour_office: 'Labour Office (DIFE / Labour Dept.)',
      government_office: 'Government Office',
      legal_aid: 'Legal Aid Office',
      police_station: 'Police Station',
      other: 'Other',
    },
    visitOutcomes: {
      completed: 'Completed',
      partial: 'Partial progress',
      rescheduled: 'Rescheduled',
      not_met: 'Could not meet',
    },
    places: {
      addPlace: 'Add Place',
      addFirstPlace: 'Add your first place',
      searchPlaceholder: 'Search places, address, or instructions...',
      allTypes: 'All place types',
      visitsCountLabel: 'visits',
      emptyTitle: 'No saved places yet',
      emptyBody:
        'Save Labour Courts, DIFE offices, legal aid centres, and counters you visit so instructions and visit records stay organized.',
      noMatchesTitle: 'No matching places found',
      noMatchesBody: 'Try adjusting your search or place type filter.',
      loading: 'Loading saved places...',
      formCreateTitle: 'Add Place',
      formEditTitle: 'Edit Place',
      nameLabel: 'Place / Institution Name',
      namePlaceholder: 'e.g., First Labour Court, Dhaka',
      typeLabel: 'Place Type',
      addressLabel: 'Address (optional)',
      addressPlaceholder: 'e.g., Kakrail / Segunbagicha, Dhaka',
      instructionsLabel: 'Directions & Counter Instructions (optional)',
      instructionsPlaceholder: 'e.g., 3rd floor, Room 304, filing desk opens 10 AM',
      notesLabel: 'Notes (optional)',
      notesPlaceholder: 'e.g., Carry two photocopies of every application',
      saveCreate: 'Save Place',
      saveEdit: 'Update Place',
      detailAddress: 'Address',
      detailInstructions: 'Counter / Floor Instructions',
      detailNotes: 'Notes',
      detailVisitsHeading: 'Visit History at This Place',
      detailNoVisits: 'No visits recorded at this place yet.',
      recordVisitHere: 'Record visit here',
      deleteConfirmTitle: 'Delete this place?',
      deleteConfirmBody:
        'Deleting this place will NOT delete your recorded Visit History. Past visits will keep the place name snapshot.',
      confirmDelete: 'Yes, Delete Place',
      savedPlacePickerLabel: 'Saved Place (optional)',
      manualLocationOption: 'Enter location manually',
      savedPlaceHint: 'Picking a saved place fills the location name and address below.',
    },
    visits: {
      recordVisit: 'Record Visit',
      recordFirstVisit: 'Record your first visit',
      searchPlaceholder: 'Search by place, person met, or discussion...',
      allPlaces: 'All places',
      allOutcomes: 'All outcomes',
      dateFromLabel: 'From date',
      dateToLabel: 'To date',
      emptyTitle: 'No visits recorded yet',
      emptyBody:
        'Log what happened during each court appearance or office visit, who you met, documents handed in, and your next step.',
      noMatchesTitle: 'No matching visits found',
      noMatchesBody: 'Try adjusting your search, place, outcome, or date filters.',
      loading: 'Loading visit history...',
      formCreateTitle: 'Record Visit',
      formEditTitle: 'Edit Visit Record',
      placePickerLabel: 'Choose Saved Place',
      useNewPlaceOption: 'Use a new / custom place',
      placeNameLabel: 'Place Name',
      placeNamePlaceholder: 'e.g., DIFE Regional Office, Dhaka',
      visitDateLabel: 'Visit Date',
      visitTimeLabel: 'Visit Time (optional)',
      outcomeLabel: 'Outcome',
      personMetLabel: 'Person Met (optional)',
      personMetPlaceholder: 'e.g., Md. Rafiqul Islam',
      personRoleLabel: 'Role / Designation (optional)',
      personRolePlaceholder: 'e.g., Labour Inspector / Clerk',
      purposeLabel: 'Purpose of Visit (optional)',
      purposePlaceholder: 'e.g., Submit unpaid wage complaint',
      discussionLabel: 'What Was Discussed / Accomplished (optional)',
      discussionPlaceholder:
        'Summarize what the officer said, reference numbers given, or progress made...',
      docsSubmittedLabel: 'Documents Submitted',
      docsSubmittedPlaceholder: 'Add document name (e.g., Signed complaint)',
      docsReceivedLabel: 'Documents Received',
      docsReceivedPlaceholder: 'Add document name (e.g., Receiving slip #42)',
      addDocItem: 'Add',
      removeDocItem: 'Remove',
      docMaxLimitReached: 'Maximum 20 items reached.',
      nextActionLabel: 'Next Action (optional)',
      nextActionPlaceholder: 'e.g., Follow up on inspection date next Tuesday',
      saveCreate: 'Save Visit',
      saveEdit: 'Update Visit',
      detailTitle: 'Visit Record',
      detailPersonMet: 'Person Met',
      detailPurpose: 'Purpose',
      detailDiscussion: 'Discussion & Summary',
      detailNoDiscussion: 'No discussion notes recorded.',
      detailDocsSubmitted: 'Documents Submitted',
      detailDocsReceived: 'Documents Received',
      detailNoDocs: 'None recorded',
      detailNextAction: 'Next Action',
      detailLinkedActivity: 'Linked to scheduled activity',
      createFollowUp: 'Create follow-up activity from this',
      deleteConfirmTitle: 'Delete this visit record?',
      deleteConfirmBody: 'This permanently removes this visit log from your history.',
      confirmDelete: 'Yes, Delete Visit',
      postSaveTitle: 'Visit saved',
      postSaveSubtitle: 'Choose any optional follow-up step below:',
      markActivityDoneQuestion: 'Mark this activity as done?',
      markActivityDoneYes: 'Mark activity as done',
      markActivityDoneDoneLabel: 'Activity marked as done',
      createFollowUpFromNextAction: 'Create follow-up activity from this',
      postSaveClose: 'Done',
    },
    personRelations: {
      official: 'Labour / Govt. Official',
      lawyer: 'Lawyer / Advocate',
      employer_side: 'Employer / HR',
      colleague: 'Co-worker / Witness',
      legal_aid: 'Legal Aid / NGO',
      other: 'Other',
    },
    people: {
      addPerson: 'Add Person',
      addFirstPerson: 'Add your first contact',
      searchPlaceholder: 'Search by name, role, or place...',
      allRelations: 'All relations',
      meetingsCountLabel: 'meetings',
      emptyTitle: 'No saved contacts yet',
      emptyBody:
        'Keep phone numbers, roles, and meeting notes for labour inspectors, lawyers, legal aid officers, HR contacts, and witnesses.',
      noMatchesTitle: 'No matching contacts found',
      noMatchesBody: 'Try adjusting your search or relation filter.',
      loading: 'Loading your contacts...',
      formCreateTitle: 'Add Person',
      formEditTitle: 'Edit Person',
      nameLabel: 'Full Name',
      namePlaceholder: 'e.g., Md. Rafiqul Islam',
      relationLabel: 'Relation / Category',
      roleLabel: 'Role / Designation (optional)',
      rolePlaceholder: 'e.g., Labour Inspector / Legal Aid Counsel',
      placePickerLabel: 'Linked Place (optional)',
      noLinkedPlaceOption: 'No saved place / enter custom place',
      customPlaceNameLabel: 'Office / Place Name (optional)',
      customPlaceNamePlaceholder: 'e.g., DIFE Regional Office, Dhaka',
      phoneLabel: 'Phone Number (optional)',
      phonePlaceholder: 'e.g., +88017XXXXXXXX',
      emailLabel: 'Email Address (optional)',
      emailPlaceholder: 'e.g., officer@example.gov.bd',
      notesLabel: 'Notes (optional)',
      notesPlaceholder: 'e.g., Best reached between 10 AM and 1 PM',
      saveCreate: 'Save Person',
      saveEdit: 'Update Person',
      callAction: 'Call',
      emailAction: 'Email',
      detailRole: 'Role / Designation',
      detailLinkedPlace: 'Linked Place',
      detailPhone: 'Phone',
      detailEmail: 'Email',
      detailNotes: 'Notes',
      detailMeetingsHeading: 'Meeting History',
      detailNoMeetings: 'No visits recorded with this person yet.',
      recordVisitWithPerson: 'Record visit with this person',
      deleteConfirmTitle: 'Delete this contact?',
      deleteConfirmBody:
        'Deleting this person will NOT delete your recorded Visit History. Past visits will keep the name and role snapshot.',
      confirmDelete: 'Yes, Delete Contact',
      placePeopleHeading: 'People Here',
      placeNoPeople: 'No contacts linked to this place yet.',
      visitPersonPickerLabel: 'Person Met (Saved Contact)',
      visitTypeNameOption: 'Type a name instead',
      savePersonToContacts: 'Save this person to my contacts',
      savedPersonLinkedHint:
        'Picking a saved contact fills name and role below and links this visit to their meeting history.',
    },
    dashboard: {
      greeting: 'Welcome back to your Legal Journey',
      todayDatePrefix: 'Today',
      quickActionsLabel: 'Quick actions',
      needsAttentionTitle: 'Needs attention',
      needsAttentionSubtitle: 'Overdue planned or in-progress steps',
      allCaughtUp: 'No overdue activities right now.',
      markDoneAction: 'Mark done',
      openAction: 'Open',
      todayTitle: 'Today',
      todayEmpty: 'Nothing scheduled for today.',
      next7DaysTitle: 'Next 7 days',
      next7DaysEmpty: 'No upcoming activities in the next 7 days.',
      nextCriticalTitle: 'Next hearing / deadline',
      nextCriticalEmpty: 'No upcoming hearing or deadline scheduled.',
      recentVisitsTitle: 'Recent visits',
      recentVisitsEmpty: 'No visits recorded yet.',
      viewVisitHistory: 'View all visits',
      pendingNextActionsTitle: 'Pending next actions',
      pendingNextActionsEmpty: 'No unscheduled follow-up actions from visits.',
      createFollowUpAction: 'Create follow-up',
      fromVisitOn: 'Visit on',
      startJourneyTitle: 'Start your legal journey',
      startJourneyBody:
        'Add your first hearing, office visit, or personal legal goal, save courts or labour offices you visit, and keep contacts and visit notes organized in one private place.',
      countdownToday: 'today',
      countdownTomorrow: 'tomorrow',
      countdownInDaysPrefix: 'in',
      countdownInDaysSuffix: 'days',
    },
    overview: {
      title: 'Weekly & Monthly Overview',
      subtitle: 'Review your activities, visits, places, and completion progress.',
      thisWeek: 'This week',
      thisMonth: 'This month',
      previousPeriod: 'Previous period',
      nextPeriod: 'Next period',
      todayButton: 'Today',
      weekStartsNote: 'Week starts on Saturday',
      summaryTotalActivities: 'Total activities',
      summaryCompleted: 'Completed',
      summaryPending: 'Pending',
      summaryMissed: 'Missed',
      summaryCancelled: 'Cancelled',
      summaryCompletionRate: 'Completion rate',
      summaryVisits: 'Visits recorded',
      summaryDistinctPlaces: 'Places visited',
      summaryPeopleMet: 'People met',
      completionProgressLabel: 'Activity completion rate',
      dailyChartTitle: 'Activities per day',
      dailyChartSubtitle: 'Daily scheduled vs completed count',
      breakdownByType: 'Activities by type',
      breakdownByOutcome: 'Visits by outcome',
      topPlacesTitle: 'Most visited places',
      topPeopleTitle: 'People met',
      completedListTitle: 'Completed activities',
      pendingListTitle: 'Still pending',
      upcomingListTitle: 'Upcoming appointments',
      visitedLocationsTitle: 'Visited locations',
      noItemsInList: 'None in this period.',
      emptyPeriodTitle: 'No activity or visits in this period',
      emptyPeriodBody:
        'Try switching to another week or month, or add an activity or visit record for these dates.',
      visitsUnit: 'visits',
      activitiesUnit: 'activities',
    },
    reminders: {
      fieldLabel: 'Reminder (optional)',
      noReminderOption: 'No reminder',
      options: {
        atTime: 'At activity time',
        '1h': '1 hour before',
        '1d': '1 day before',
        '2d': '2 days before',
      },
      badgeLabels: {
        atTime: 'At time',
        '1h': '1h before',
        '1d': '1d before',
        '2d': '2d before',
      },
      defaultTimeHelper: 'No time set: reminder is based on 9:00 AM (Dhaka).',
      bannerTitle: 'Reminders',
      bannerAriaLabel: 'Active legal journey reminders',
      dueSoonLabel: 'Due soon',
      dueNowLabel: 'Due now',
      overdueByPrefix: 'Overdue by',
      overdueBySuffix: '',
      dayShort: 'day',
      daysShort: 'days',
      hourShort: 'hr',
      hoursShort: 'hrs',
      minuteShort: 'min',
      minutesShort: 'min',
      openAction: 'Open',
      markDoneAction: 'Mark done',
      snoozeAction: 'Snooze',
      dismissAction: 'Dismiss',
      snoozeDialogTitle: 'Snooze reminder for:',
      snooze1Hour: '1 hour',
      snoozeTomorrow9Am: 'Tomorrow 9:00 AM (Dhaka)',
      snoozeCancel: 'Cancel',
      showMorePrefix: '+',
      showMoreSuffix: 'more',
      showLess: 'Show fewer',
      dhakaTimeSuffix: 'Dhaka',
    },
  },
  bn: {
    pageTitle: 'আমার আইনি যাত্রা',
    pageSubtitle:
      'আপনার শুনানি, অফিস পরিদর্শন, নথি জমা, সময়সীমা ও ব্যক্তিগত লক্ষ্য একটি ব্যক্তিগত টাইমলাইনে গুছিয়ে রাখুন।',
    addActivity: 'কার্যক্রম যোগ করুন',
    addFirstActivity: 'প্রথম কার্যক্রম যোগ করুন',
    signInTitle: 'আমার আইনি যাত্রা দেখতে অনুগ্রহ করে সাইন ইন করুন',
    signInSubtitle:
      'আপনার শুনানি, অফিস পরিদর্শন, সময়সীমা ও লক্ষ্যগুলো আপনার ব্যক্তিগত অ্যাকাউন্টে সুরক্ষিত থাকে। টাইমলাইন দেখতে ও পরিচালনা করতে সাইন ইন করুন।',
    signInGoogle: 'Google দিয়ে চালিয়ে যান',
    signInEmailTab: 'সাইন ইন',
    registerTab: 'নতুন অ্যাকাউন্ট',
    emailLabel: 'ইমেইল ঠিকানা',
    passwordLabel: 'পাসওয়ার্ড',
    displayNameLabel: 'পূর্ণ নাম (ঐচ্ছিক)',
    signInSubmit: 'ইমেইল দিয়ে সাইন ইন',
    registerSubmit: 'বিনামূল্যে অ্যাকাউন্ট খুলুন',
    signInDivider: 'অথবা ইমেইল ও পাসওয়ার্ড ব্যবহার করুন',
    stats: {
      today: 'আজ',
      upcoming: 'আসন্ন',
      overdue: 'মেয়াদোত্তীর্ণ',
      done: 'সম্পন্ন',
    },
    filters: {
      searchPlaceholder: 'শিরোনাম দিয়ে খুঁজুন...',
      searchLabel: 'শিরোনাম দিয়ে কার্যক্রম খুঁজুন',
      statusLabel: 'অবস্থা',
      typeLabel: 'ধরন',
      priorityLabel: 'অগ্রাধিকার',
      allStatuses: 'সব অবস্থা',
      allTypes: 'সব ধরন',
      allPriorities: 'সব অগ্রাধিকার',
      goalsOnly: 'শুধু লক্ষ্যসমূহ',
      clearFilters: 'ফিল্টার মুছুন',
    },
    sections: {
      past: 'অতীত',
      today: 'আজ',
      upcoming: 'আসন্ন',
    },
    badges: {
      goal: 'লক্ষ্য',
      activity: 'কার্যক্রম',
      overdue: 'মেয়াদোত্তীর্ণ',
    },
    types: {
      hearing: 'শুনানি',
      office_visit: 'অফিস পরিদর্শন',
      meeting: 'সাক্ষাৎ',
      submission: 'নথি জমা',
      follow_up: 'ফলো-আপ',
      deadline: 'শেষ সময়সীমা',
      other: 'অন্যান্য',
    },
    priorities: {
      low: 'কম অগ্রাধিকার',
      medium: 'মাঝারি অগ্রাধিকার',
      high: 'জরুরি অগ্রাধিকার',
    },
    statuses: {
      planned: 'পরিকল্পিত',
      in_progress: 'চলমান',
      done: 'সম্পন্ন',
      missed: 'বাদ পড়েছে',
      cancelled: 'বাতিল',
    },
    form: {
      createTitle: 'নতুন কার্যক্রম বা লক্ষ্য যোগ করুন',
      editTitle: 'কার্যক্রম বা লক্ষ্য সম্পাদনা করুন',
      titleLabel: 'শিরোনাম',
      titlePlaceholder: 'যেমন: ডাইফ (DIFE) অফিসে বকেয়া বেতনের অভিযোগ জমা',
      kindLabel: 'ধরন নির্বাচন',
      kindActivity: 'নির্ধারিত কার্যক্রম',
      kindGoal: 'ভবিষ্যৎ লক্ষ্য',
      typeLabel: 'কার্যক্রমের ধরন',
      dateLabel: 'তারিখ',
      timeLabel: 'সময় (ঐচ্ছিক)',
      priorityLabel: 'অগ্রাধিকার',
      statusLabel: 'অবস্থা',
      locationNameLabel: 'স্থানের নাম (ঐচ্ছিক)',
      locationNamePlaceholder: 'যেমন: কলকারখানা ও প্রতিষ্ঠান পরিদর্শন অধিদপ্তর',
      locationAddressLabel: 'ঠিকানা (ঐচ্ছিক)',
      locationAddressPlaceholder: 'যেমন: ১৯৬ শহীদ সৈয়দ নজরুল ইসলাম সরণি, ঢাকা',
      visitPurposeLabel: 'পরিদর্শনের উদ্দেশ্য (ঐচ্ছিক)',
      visitPurposePlaceholder: 'যেমন: বকেয়া মজুরির পরিদর্শন আবেদন জমা',
      instructionsLabel: 'প্রস্তুতি ও নির্দেশনা (ঐচ্ছিক)',
      instructionsPlaceholder:
        'যেমন: এনআইডি কপি, নিয়োগপত্র ও বেতনের স্লিপ সঙ্গে রাখুন',
      descriptionLabel: 'বিবরণ / নোট (ঐচ্ছিক)',
      descriptionPlaceholder: 'এই ধাপের গুরুত্বপূর্ণ তথ্য বা মনে রাখার কথা লিখুন...',
      saveCreate: 'সংরক্ষণ করুন',
      saveEdit: 'পরিবর্তন সংরক্ষণ করুন',
      saving: 'সংরক্ষণ হচ্ছে...',
      cancel: 'বাতিল',
      requiredMark: 'আবশ্যক',
    },
    detail: {
      close: 'বিস্তারিত বন্ধ করুন',
      edit: 'সম্পাদনা',
      delete: 'মুছে ফেলুন',
      quickStatusTitle: 'দ্রুত অবস্থা পরিবর্তন',
      markDone: 'সম্পন্ন করুন',
      markInProgress: 'চলমান',
      markMissed: 'বাদ পড়েছে',
      markCancelled: 'বাতিল করুন',
      dateAndTime: 'তারিখ ও সময়',
      location: 'স্থান',
      purpose: 'উদ্দেশ্য',
      instructions: 'প্রস্তুতি ও নির্দেশনা',
      description: 'বিবরণ',
      noTimeSet: 'সারা দিন / নির্দিষ্ট সময় নেই',
      noDescription: 'অতিরিক্ত কোনো বিবরণ লেখা হয়নি।',
      deleteConfirmTitle: 'এই কার্যক্রমটি মুছে ফেলবেন?',
      deleteConfirmBody:
        'এটি আপনার আইনি যাত্রার টাইমলাইন থেকে স্থায়ীভাবে মুছে যাবে।',
      confirmDelete: 'হ্যাঁ, মুছে ফেলুন',
      deleting: 'মুছে ফেলা হচ্ছে...',
      cancelDelete: 'রেখে দিন',
    },
    empty: {
      noActivitiesTitle: 'আপনার আইনি যাত্রার টাইমলাইন এখনো খালি',
      noActivitiesBody:
        'শুনানি, অফিস পরিদর্শন, কাগজপত্র জমার তারিখ ও ব্যক্তিগত লক্ষ্য যোগ করে আপনার প্রতিটি ধাপ গুছিয়ে রাখুন।',
      noMatchesTitle: 'মিলে যায় এমন কোনো কার্যক্রম পাওয়া যায়নি',
      noMatchesBody:
        'অনুসন্ধান বা ফিল্টার পরিবর্তন করে দেখুন, অথবা নতুন একটি কার্যক্রম যোগ করুন।',
    },
    states: {
      loading: 'আপনার আইনি যাত্রা লোড হচ্ছে...',
      errorTitle: 'আইনি যাত্রার তথ্য সিঙ্ক করা যায়নি',
      dismiss: 'বন্ধ করুন',
    },
    tabs: {
      dashboard: 'ড্যাশবোর্ড',
      timeline: 'টাইমলাইন',
      overview: 'সংক্ষিপ্ত চিত্র',
      places: 'স্থানসমূহ',
      visits: 'পরিদর্শন ইতিহাস',
      people: 'যোগাযোগ ও ব্যক্তি',
    },
    placeTypes: {
      court: 'আদালত',
      labour_office: 'শ্রম অফিস / ডাইফ (DIFE)',
      government_office: 'সরকারি অফিস',
      legal_aid: 'লিগ্যাল এইড অফিস',
      police_station: 'থানা / পুলিশ স্টেশন',
      other: 'অন্যান্য',
    },
    visitOutcomes: {
      completed: 'সম্পন্ন হয়েছে',
      partial: 'আংশিক অগ্রগতি',
      rescheduled: 'পুনঃনির্ধারিত',
      not_met: 'সাক্ষাৎ হয়নি',
    },
    places: {
      addPlace: 'স্থান যোগ করুন',
      addFirstPlace: 'প্রথম স্থান যোগ করুন',
      searchPlaceholder: 'স্থানের নাম, ঠিকানা বা নির্দেশনা খুঁজুন...',
      allTypes: 'সব ধরনের স্থান',
      visitsCountLabel: 'বার পরিদর্শন',
      emptyTitle: 'এখনো কোনো স্থান সংরক্ষিত নেই',
      emptyBody:
        'শ্রম আদালত, ডাইফ অফিস বা লিগ্যাল এইড সেন্টার সংরক্ষণ করুন যাতে ফ্লোর, রুম ও পরিদর্শন ইতিহাস সহজে পাওয়া যায়।',
      noMatchesTitle: 'মিলে যায় এমন কোনো স্থান পাওয়া যায়নি',
      noMatchesBody: 'অনুসন্ধান বা স্থানের ধরন পরিবর্তন করে দেখুন।',
      loading: 'সংরক্ষিত স্থান লোড হচ্ছে...',
      formCreateTitle: 'নতুন স্থান যোগ করুন',
      formEditTitle: 'স্থানের তথ্য সম্পাদনা',
      nameLabel: 'স্থান / প্রতিষ্ঠানের নাম',
      namePlaceholder: 'যেমন: প্রথম শ্রম আদালত, ঢাকা',
      typeLabel: 'স্থানের ধরন',
      addressLabel: 'ঠিকানা (ঐচ্ছিক)',
      addressPlaceholder: 'যেমন: কাকরাইল / সেগুনবাগিচা, ঢাকা',
      instructionsLabel: 'ফ্লোর / কাউন্টার নির্দেশনা (ঐচ্ছিক)',
      instructionsPlaceholder: 'যেমন: ৩য় তলা, কক্ষ ৩০৪, সকাল ১০টায় ফাইলিং ডেস্ক খোলে',
      notesLabel: 'নোট (ঐচ্ছিক)',
      notesPlaceholder: 'যেমন: প্রতিটি আবেদনের ২ কপি ফটোকপি সঙ্গে রাখুন',
      saveCreate: 'স্থান সংরক্ষণ করুন',
      saveEdit: 'পরিবর্তন সংরক্ষণ করুন',
      detailAddress: 'ঠিকানা',
      detailInstructions: 'কাউন্টার ও নির্দেশনা',
      detailNotes: 'নোট',
      detailVisitsHeading: 'এই স্থানের পরিদর্শন ইতিহাস',
      detailNoVisits: 'এই স্থানে এখনো কোনো পরিদর্শন নথিভুক্ত হয়নি।',
      recordVisitHere: 'এখানে পরিদর্শন যোগ করুন',
      deleteConfirmTitle: 'এই স্থানটি মুছে ফেলবেন?',
      deleteConfirmBody:
        'স্থানটি মুছে ফেললেও আপনার পরিদর্শনের ইতিহাস মুছবে না। পূর্বের পরিদর্শনগুলোতে স্থানের নাম সংরক্ষিত থাকবে।',
      confirmDelete: 'হ্যাঁ, স্থান মুছুন',
      savedPlacePickerLabel: 'সংরক্ষিত স্থান (ঐচ্ছিক)',
      manualLocationOption: 'নিজে ঠিকানা লিখুন',
      savedPlaceHint: 'সংরক্ষিত স্থান বেছে নিলে নিচের নাম ও ঠিকানা স্বয়ংক্রিয়ভাবে পূরণ হবে।',
    },
    visits: {
      recordVisit: 'পরিদর্শন নথিভুক্ত করুন',
      recordFirstVisit: 'প্রথম পরিদর্শন নথিভুক্ত করুন',
      searchPlaceholder: 'স্থান, ব্যক্তির নাম বা আলোচনা খুঁজুন...',
      allPlaces: 'সব স্থান',
      allOutcomes: 'সব ফলাফল',
      dateFromLabel: 'শুরুর তারিখ',
      dateToLabel: 'শেষ তারিখ',
      emptyTitle: 'এখনো কোনো পরিদর্শন নথিভুক্ত হয়নি',
      emptyBody:
        'প্রতিটি শুনানি বা অফিস পরিদর্শনে কার সাথে কথা হলো, কী কাগজ জমা দিলেন এবং পরবর্তী করণীয় কী—তা লিখে রাখুন।',
      noMatchesTitle: 'মিলে যায় এমন কোনো পরিদর্শন পাওয়া যায়নি',
      noMatchesBody: 'অনুসন্ধান, স্থান, ফলাফল বা তারিখ ফিল্টার পরিবর্তন করে দেখুন।',
      loading: 'পরিদর্শন ইতিহাস লোড হচ্ছে...',
      formCreateTitle: 'পরিদর্শন নথিভুক্ত করুন',
      formEditTitle: 'পরিদর্শন তথ্য সম্পাদনা',
      placePickerLabel: 'সংরক্ষিত স্থান নির্বাচন করুন',
      useNewPlaceOption: 'নতুন / অন্য স্থান লিখুন',
      placeNameLabel: 'স্থানের নাম',
      placeNamePlaceholder: 'যেমন: ডাইফ আঞ্চলিক অফিস, ঢাকা',
      visitDateLabel: 'পরিদর্শনের তারিখ',
      visitTimeLabel: 'সময় (ঐচ্ছিক)',
      outcomeLabel: 'ফলাফল',
      personMetLabel: 'যার সাথে সাক্ষাৎ হয়েছে (ঐচ্ছিক)',
      personMetPlaceholder: 'যেমন: মো. রফিকুল ইসলাম',
      personRoleLabel: 'পদবি / ভূমিকা (ঐচ্ছিক)',
      personRolePlaceholder: 'যেমন: শ্রম পরিদর্শক / অফিস সহকারী',
      purposeLabel: 'পরিদর্শনের উদ্দেশ্য (ঐচ্ছিক)',
      purposePlaceholder: 'যেমন: বকেয়া মজুরির অভিযোগ জমা দেওয়া',
      discussionLabel: 'কী আলোচনা বা কাজ হয়েছে (ঐচ্ছিক)',
      discussionPlaceholder:
        'কর্মকর্তা কী বলেছেন, ডকেট/রেফারেন্স নম্বর বা কাজের অগ্রগতি লিখুন...',
      docsSubmittedLabel: 'জমাকৃত কাগজপত্র',
      docsSubmittedPlaceholder: 'কাগজের নাম লিখুন (যেমন: স্বাক্ষরিত অভিযোগপত্র)',
      docsReceivedLabel: 'প্রাপ্ত কাগজপত্র',
      docsReceivedPlaceholder: 'কাগজের নাম লিখুন (যেমন: রিসিভ কপি #৪২)',
      addDocItem: 'যোগ করুন',
      removeDocItem: 'মুছুন',
      docMaxLimitReached: 'সর্বোচ্চ ২০টি আইটেম যোগ করা যাবে।',
      nextActionLabel: 'পরবর্তী করণীয় (ঐচ্ছিক)',
      nextActionPlaceholder: 'যেমন: আগামী মঙ্গলবার পরিদর্শনের তারিখ জানতে ফলো-আপ করুন',
      saveCreate: 'পরিদর্শন সংরক্ষণ করুন',
      saveEdit: 'পরিবর্তন সংরক্ষণ করুন',
      detailTitle: 'পরিদর্শন বিবরণ',
      detailPersonMet: 'সাক্ষাৎকৃত ব্যক্তি',
      detailPurpose: 'উদ্দেশ্য',
      detailDiscussion: 'আলোচনা ও সারসংক্ষেপ',
      detailNoDiscussion: 'কোনো আলোচনার নোট লেখা হয়নি।',
      detailDocsSubmitted: 'জমাকৃত কাগজপত্র',
      detailDocsReceived: 'প্রাপ্ত কাগজপত্র',
      detailNoDocs: 'কোনো নথি উল্লেখ নেই',
      detailNextAction: 'পরবর্তী করণীয়',
      detailLinkedActivity: 'নির্ধারিত কার্যক্রমের সাথে যুক্ত',
      createFollowUp: 'এখান থেকে ফলো-আপ কার্যক্রম তৈরি করুন',
      deleteConfirmTitle: 'এই পরিদর্শন তথ্যটি মুছে ফেলবেন?',
      deleteConfirmBody: 'এটি আপনার পরিদর্শন ইতিহাস থেকে স্থায়ীভাবে মুছে যাবে।',
      confirmDelete: 'হ্যাঁ, মুছে ফেলুন',
      postSaveTitle: 'পরিদর্শন সংরক্ষিত হয়েছে',
      postSaveSubtitle: 'প্রয়োজন হলে নিচের পরবর্তী ধাপ বেছে নিন:',
      markActivityDoneQuestion: 'এই কার্যক্রমটি সম্পন্ন হিসেবে চিহ্নিত করবেন?',
      markActivityDoneYes: 'সম্পন্ন হিসেবে চিহ্নিত করুন',
      markActivityDoneDoneLabel: 'কার্যক্রমটি সম্পন্ন হয়েছে',
      createFollowUpFromNextAction: 'এখান থেকে ফলো-আপ কার্যক্রম তৈরি করুন',
      postSaveClose: 'ঠিক আছে',
    },
    personRelations: {
      official: 'সরকারি / শ্রম কর্মকর্তা',
      lawyer: 'আইনজীবী',
      employer_side: 'মালিকপক্ষ / এইচআর',
      colleague: 'সহকর্মী / সাক্ষী',
      legal_aid: 'লিগ্যাল এইড / এনজিও',
      other: 'অন্যান্য',
    },
    people: {
      addPerson: 'ব্যক্তি যোগ করুন',
      addFirstPerson: 'প্রথম যোগাযোগ যোগ করুন',
      searchPlaceholder: 'নাম, পদবি বা স্থান দিয়ে খুঁজুন...',
      allRelations: 'সব ধরন',
      meetingsCountLabel: 'বার সাক্ষাৎ',
      emptyTitle: 'এখনো কোনো যোগাযোগ সংরক্ষিত নেই',
      emptyBody:
        'শ্রম পরিদর্শক, আইনজীবী, লিগ্যাল এইড কর্মকর্তা, এইচআর বা সাক্ষীদের ফোন নম্বর, পদবি ও সাক্ষাতের ইতিহাস এখানে সংরক্ষণ করুন।',
      noMatchesTitle: 'মিলে যায় এমন কোনো ব্যক্তি পাওয়া যায়নি',
      noMatchesBody: 'অনুসন্ধান বা সম্পর্কের ফিল্টার পরিবর্তন করে দেখুন।',
      loading: 'সংরক্ষিত যোগাযোগ লোড হচ্ছে...',
      formCreateTitle: 'নতুন ব্যক্তি যোগ করুন',
      formEditTitle: 'ব্যক্তির তথ্য সম্পাদনা',
      nameLabel: 'পূর্ণ নাম',
      namePlaceholder: 'যেমন: মো. রফিকুল ইসলাম',
      relationLabel: 'সম্পর্ক / শ্রেণি',
      roleLabel: 'পদবি / ভূমিকা (ঐচ্ছিক)',
      rolePlaceholder: 'যেমন: শ্রম পরিদর্শক / লিগ্যাল এইড আইনজীবী',
      placePickerLabel: 'সংশ্লিষ্ট স্থান (ঐচ্ছিক)',
      noLinkedPlaceOption: 'সংরক্ষিত স্থান নেই / নিজে লিখুন',
      customPlaceNameLabel: 'অফিস / স্থানের নাম (ঐচ্ছিক)',
      customPlaceNamePlaceholder: 'যেমন: ডাইফ আঞ্চলিক অফিস, ঢাকা',
      phoneLabel: 'ফোন নম্বর (ঐচ্ছিক)',
      phonePlaceholder: 'যেমন: +88017XXXXXXXX',
      emailLabel: 'ইমেইল (ঐচ্ছিক)',
      emailPlaceholder: 'যেমন: officer@example.gov.bd',
      notesLabel: 'নোট (ঐচ্ছিক)',
      notesPlaceholder: 'যেমন: সকাল ১০টা থেকে দুপুর ১টার মধ্যে যোগাযোগ করা ভালো',
      saveCreate: 'ব্যক্তি সংরক্ষণ করুন',
      saveEdit: 'পরিবর্তন সংরক্ষণ করুন',
      callAction: 'কল করুন',
      emailAction: 'ইমেইল',
      detailRole: 'পদবি / ভূমিকা',
      detailLinkedPlace: 'সংশ্লিষ্ট স্থান',
      detailPhone: 'ফোন নম্বর',
      detailEmail: 'ইমেইল',
      detailNotes: 'নোট',
      detailMeetingsHeading: 'সাক্ষাতের ইতিহাস',
      detailNoMeetings: 'এই ব্যক্তির সাথে এখনো কোনো পরিদর্শন নথিভুক্ত হয়নি।',
      recordVisitWithPerson: 'এই ব্যক্তির সাথে পরিদর্শন যোগ করুন',
      deleteConfirmTitle: 'এই যোগাযোগটি মুছে ফেলবেন?',
      deleteConfirmBody:
        'এই ব্যক্তিকে মুছে ফেললেও আপনার পরিদর্শনের ইতিহাস মুছবে না। পূর্বের পরিদর্শনগুলোতে নাম ও পদবি সংরক্ষিত থাকবে।',
      confirmDelete: 'হ্যাঁ, যোগাযোগ মুছুন',
      placePeopleHeading: 'এখানকার সংশ্লিষ্ট ব্যক্তিবর্গ',
      placeNoPeople: 'এই স্থানের সাথে এখনো কোনো ব্যক্তি যুক্ত নেই।',
      visitPersonPickerLabel: 'সাক্ষাৎকৃত ব্যক্তি (সংরক্ষিত যোগাযোগ)',
      visitTypeNameOption: 'নিজে নাম লিখুন',
      savePersonToContacts: 'এই ব্যক্তিকে যোগাযোগে সংরক্ষণ করুন',
      savedPersonLinkedHint:
        'সংরক্ষিত ব্যক্তি বেছে নিলে নিচের নাম ও পদবি পূরণ হবে এবং পরিদর্শনটি তাঁর সাক্ষাতের ইতিহাসে যুক্ত হবে।',
    },
    dashboard: {
      greeting: 'আপনার আইনি যাত্রায় স্বাগতম',
      todayDatePrefix: 'আজ',
      quickActionsLabel: 'দ্রুত কাজ',
      needsAttentionTitle: 'জরুরি মনোযোগ প্রয়োজন',
      needsAttentionSubtitle: 'মেয়াদোত্তীর্ণ পরিকল্পিত বা চলমান কাজ',
      allCaughtUp: 'এই মুহূর্তে কোনো মেয়াদোত্তীর্ণ কাজ নেই।',
      markDoneAction: 'সম্পন্ন করুন',
      openAction: 'খুলুন',
      todayTitle: 'আজকের কাজ',
      todayEmpty: 'আজকের জন্য কোনো কার্যক্রম নির্ধারিত নেই।',
      next7DaysTitle: 'আগামী ৭ দিন',
      next7DaysEmpty: 'আগামী ৭ দিনে কোনো আসন্ন কার্যক্রম নেই।',
      nextCriticalTitle: 'পরবর্তী শুনানি / শেষ সময়সীমা',
      nextCriticalEmpty: 'আসন্ন কোনো শুনানি বা শেষ সময়সীমা নির্ধারিত নেই।',
      recentVisitsTitle: 'সাম্প্রতিক পরিদর্শন',
      recentVisitsEmpty: 'এখনো কোনো পরিদর্শন নথিভুক্ত হয়নি।',
      viewVisitHistory: 'সব পরিদর্শন দেখুন',
      pendingNextActionsTitle: 'অপেক্ষমাণ পরবর্তী করণীয়',
      pendingNextActionsEmpty: 'পরিদর্শন থেকে কোনো অসমাপ্ত করণীয় নেই।',
      createFollowUpAction: 'ফলো-আপ তৈরি করুন',
      fromVisitOn: 'পরিদর্শনের তারিখ',
      startJourneyTitle: 'আপনার আইনি যাত্রা শুরু করুন',
      startJourneyBody:
        'আপনার প্রথম শুনানি, অফিস পরিদর্শন বা লক্ষ্য যোগ করুন। আদালত, শ্রম অফিস ও পরিচিতজনদের তথ্য গুছিয়ে রাখুন।',
      countdownToday: 'আজ',
      countdownTomorrow: 'আগামীকাল',
      countdownInDaysPrefix: '',
      countdownInDaysSuffix: 'দিন বাকি',
    },
    overview: {
      title: 'সাপ্তাহিক ও মাসিক সংক্ষিপ্ত চিত্র',
      subtitle: 'নির্বাচিত সময়ের কার্যক্রম, পরিদর্শন, স্থান ও অগ্রগতি দেখুন।',
      thisWeek: 'এই সপ্তাহ',
      thisMonth: 'এই মাস',
      previousPeriod: 'পূর্ববর্তী সময়',
      nextPeriod: 'পরবর্তী সময়',
      todayButton: 'আজ',
      weekStartsNote: 'সপ্তাহ শুরু: শনিবার',
      summaryTotalActivities: 'মোট কার্যক্রম',
      summaryCompleted: 'সম্পন্ন',
      summaryPending: 'অপেক্ষমাণ',
      summaryMissed: 'বাদ পড়েছে',
      summaryCancelled: 'বাতিল',
      summaryCompletionRate: 'সম্পন্নের হার',
      summaryVisits: 'মোট পরিদর্শন',
      summaryDistinctPlaces: 'পরিদর্শিত স্থান',
      summaryPeopleMet: 'সাক্ষাৎকৃত ব্যক্তি',
      completionProgressLabel: 'কার্যক্রম সম্পন্নের হার',
      dailyChartTitle: 'দৈনিক কার্যক্রম',
      dailyChartSubtitle: 'প্রতিদিনের নির্ধারিত বনাম সম্পন্ন কাজ',
      breakdownByType: 'ধরন অনুযায়ী কার্যক্রম',
      breakdownByOutcome: 'ফলাফল অনুযায়ী পরিদর্শন',
      topPlacesTitle: 'সবচেয়ে বেশি পরিদর্শিত স্থান',
      topPeopleTitle: 'সাক্ষাৎকৃত ব্যক্তিবর্গ',
      completedListTitle: 'সম্পন্ন কার্যক্রমসমূহ',
      pendingListTitle: 'এখনো অপেক্ষমাণ',
      upcomingListTitle: 'আসন্ন অ্যাপয়েন্টমেন্ট',
      visitedLocationsTitle: 'পরিদর্শিত স্থানসমূহ',
      noItemsInList: 'এই সময়ে কোনো তথ্য নেই।',
      emptyPeriodTitle: 'এই সময়ে কোনো কার্যক্রম বা পরিদর্শন নেই',
      emptyPeriodBody:
        'অন্য সপ্তাহ বা মাস নির্বাচন করুন, অথবা এই সময়ের জন্য নতুন কার্যক্রম বা পরিদর্শন যোগ করুন।',
      visitsUnit: 'টি পরিদর্শন',
      activitiesUnit: 'টি কার্যক্রম',
    },
    reminders: {
      fieldLabel: 'রিমাইন্ডার (ঐচ্ছিক)',
      noReminderOption: 'কোনো রিমাইন্ডার নেই',
      options: {
        atTime: 'ঠিক নির্ধারিত সময়ে',
        '1h': '১ ঘণ্টা আগে',
        '1d': '১ দিন আগে',
        '2d': '২ দিন আগে',
      },
      badgeLabels: {
        atTime: 'ঠিক সময়ে',
        '1h': '১ ঘণ্টা আগে',
        '1d': '১ দিন আগে',
        '2d': '২ দিন আগে',
      },
      defaultTimeHelper:
        'নির্দিষ্ট সময় না থাকায় ঢাকা সময় সকাল ৯:০০টা ধরে রিমাইন্ডার কাজ করবে।',
      bannerTitle: 'রিমাইন্ডারসমূহ',
      bannerAriaLabel: 'সক্রিয় আইনি যাত্রার রিমাইন্ডার',
      dueSoonLabel: 'শীঘ্রই সময় হচ্ছে',
      dueNowLabel: 'এখনই সময়',
      overdueByPrefix: '',
      overdueBySuffix: 'পার হয়েছে',
      dayShort: 'দিন',
      daysShort: 'দিন',
      hourShort: 'ঘণ্টা',
      hoursShort: 'ঘণ্টা',
      minuteShort: 'মিনিট',
      minutesShort: 'মিনিট',
      openAction: 'খুলুন',
      markDoneAction: 'সম্পন্ন করুন',
      snoozeAction: 'পরে মনে করান',
      dismissAction: 'বন্ধ করুন',
      snoozeDialogTitle: 'রিমাইন্ডার স্থগিত করুন:',
      snooze1Hour: '১ ঘণ্টা পর',
      snoozeTomorrow9Am: 'আগামীকাল সকাল ৯:০০টা (ঢাকা)',
      snoozeCancel: 'বাতিল',
      showMorePrefix: 'আরও',
      showMoreSuffix: 'টি',
      showLess: 'কম দেখান',
      dhakaTimeSuffix: 'ঢাকা',
    },
  },
};
