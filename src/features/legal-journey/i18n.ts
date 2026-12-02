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
  },
};
