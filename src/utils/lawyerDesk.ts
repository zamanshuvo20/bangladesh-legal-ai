import type {
  Language,
  LetterVerificationRequest,
  LetterVerificationStatus,
  UserRole,
} from '../types/legal';

export const LETTER_VERIFICATION_LIMITS = {
  titleMin: 3,
  titleMax: 200,
  complaintTypeMin: 2,
  complaintTypeMax: 120,
  letterMin: 20,
  letterMax: 30000,
  optionalFieldMax: 200,
  designationMax: 120,
  reviewCommentsMax: 2000,
} as const;

export interface SubmitLetterVerificationInput {
  complaintType: string;
  outputLanguage: Language;
  originalLetter: string;
  requesterName?: string;
  workplaceName?: string;
  designation?: string;
  title?: string;
}

export interface SanitizedLetterVerificationInput {
  title: string;
  complaintType: string;
  outputLanguage: Language;
  originalLetter: string;
  requesterName?: string;
  workplaceName?: string;
  designation?: string;
}

export interface SubmitValidationResult {
  valid: boolean;
  error?: string;
  sanitized?: SanitizedLetterVerificationInput;
}

export interface LawyerReviewInput {
  verifiedLetter: string;
  reviewComments?: string;
}

export interface LawyerReviewValidationResult {
  valid: boolean;
  error?: string;
  sanitized?: {
    verifiedLetter: string;
    reviewComments?: string;
  };
}

export function normalizeStoredUserRole(rawRole: unknown): UserRole {
  if (rawRole === 'admin') return 'admin';
  if (rawRole === 'lawyer') return 'lawyer';
  return 'user';
}

export function canAccessLawyerDesk(params: {
  isAuthenticated: boolean;
  emailVerified?: boolean;
  role: UserRole;
}): boolean {
  if (!params.isAuthenticated || !params.emailVerified) {
    return false;
  }
  return params.role === 'lawyer' || params.role === 'admin';
}

export function buildVerificationTitle(params: {
  complaintType?: string;
  workplaceName?: string;
  outputLanguage?: Language;
}): string {
  const type = (params.complaintType ?? '').trim();
  const workplace = (params.workplaceName ?? '').trim();

  if (type && workplace) {
    return `${type} — ${workplace}`.slice(0, LETTER_VERIFICATION_LIMITS.titleMax);
  }
  if (type) {
    return type.slice(0, LETTER_VERIFICATION_LIMITS.titleMax);
  }
  if (workplace) {
    return `${params.outputLanguage === 'bn' ? 'অভিযোগপত্র' : 'Complaint Letter'} — ${workplace}`.slice(
      0,
      LETTER_VERIFICATION_LIMITS.titleMax
    );
  }
  return params.outputLanguage === 'bn'
    ? 'কর্মক্ষেত্রের অভিযোগপত্র যাচাইয়ের অনুরোধ'
    : 'Workplace Complaint Letter Review';
}

export function validateLetterVerificationInput(
  input: SubmitLetterVerificationInput
): SubmitValidationResult {
  const complaintType = (input.complaintType ?? '').trim();
  const originalLetter = (input.originalLetter ?? '').trim();
  const requesterName = (input.requesterName ?? '').trim();
  const workplaceName = (input.workplaceName ?? '').trim();
  const designation = (input.designation ?? '').trim();
  const outputLanguage: Language = input.outputLanguage === 'bn' ? 'bn' : 'en';

  const resolvedComplaintType =
    complaintType.length >= LETTER_VERIFICATION_LIMITS.complaintTypeMin
      ? complaintType.slice(0, LETTER_VERIFICATION_LIMITS.complaintTypeMax)
      : outputLanguage === 'bn'
      ? 'কর্মক্ষেত্রের অভিযোগ'
      : 'Workplace Complaint';

  const title = (
    input.title?.trim() ||
    buildVerificationTitle({
      complaintType: resolvedComplaintType,
      workplaceName,
      outputLanguage,
    })
  ).slice(0, LETTER_VERIFICATION_LIMITS.titleMax);

  if (title.length < LETTER_VERIFICATION_LIMITS.titleMin) {
    return {
      valid: false,
      error: 'A letter title or complaint type is required before submitting.',
    };
  }

  if (originalLetter.length < LETTER_VERIFICATION_LIMITS.letterMin) {
    return {
      valid: false,
      error: 'The complaint letter text is too short to submit for lawyer review.',
    };
  }

  if (originalLetter.length > LETTER_VERIFICATION_LIMITS.letterMax) {
    return {
      valid: false,
      error: `Complaint letter exceeds the maximum ${LETTER_VERIFICATION_LIMITS.letterMax.toLocaleString()} character limit.`,
    };
  }

  const sanitized: SanitizedLetterVerificationInput = {
    title,
    complaintType: resolvedComplaintType,
    outputLanguage,
    originalLetter,
    ...(requesterName
      ? {
          requesterName: requesterName.slice(
            0,
            LETTER_VERIFICATION_LIMITS.optionalFieldMax
          ),
        }
      : {}),
    ...(workplaceName
      ? {
          workplaceName: workplaceName.slice(
            0,
            LETTER_VERIFICATION_LIMITS.optionalFieldMax
          ),
        }
      : {}),
    ...(designation
      ? {
          designation: designation.slice(
            0,
            LETTER_VERIFICATION_LIMITS.designationMax
          ),
        }
      : {}),
  };

  return {
    valid: true,
    sanitized,
  };
}

export function validateLawyerReviewInput(
  input: LawyerReviewInput
): LawyerReviewValidationResult {
  const verifiedLetter = (input.verifiedLetter ?? '').trim();
  const reviewComments = (input.reviewComments ?? '').trim();

  if (verifiedLetter.length < LETTER_VERIFICATION_LIMITS.letterMin) {
    return {
      valid: false,
      error: 'Reviewed complaint letter cannot be empty or shorter than 20 characters.',
    };
  }

  if (verifiedLetter.length > LETTER_VERIFICATION_LIMITS.letterMax) {
    return {
      valid: false,
      error: `Reviewed letter exceeds ${LETTER_VERIFICATION_LIMITS.letterMax.toLocaleString()} characters.`,
    };
  }

  if (reviewComments.length > LETTER_VERIFICATION_LIMITS.reviewCommentsMax) {
    return {
      valid: false,
      error: `Review comments must be ${LETTER_VERIFICATION_LIMITS.reviewCommentsMax.toLocaleString()} characters or fewer.`,
    };
  }

  return {
    valid: true,
    sanitized: {
      verifiedLetter,
      ...(reviewComments ? { reviewComments } : {}),
    },
  };
}

export function sortLetterVerificationsForUser(
  items: LetterVerificationRequest[]
): LetterVerificationRequest[] {
  return [...items].sort((a, b) => {
    const aMs = a.createdAtMs ?? Date.parse(a.createdAt || '') ?? 0;
    const bMs = b.createdAtMs ?? Date.parse(b.createdAt || '') ?? 0;
    return bMs - aMs;
  });
}

export function sortLawyerDeskQueue(
  items: LetterVerificationRequest[]
): LetterVerificationRequest[] {
  return [...items].sort((a, b) => {
    if (a.status !== b.status) {
      return a.status === 'Pending' ? -1 : 1;
    }
    const aMs = a.createdAtMs ?? Date.parse(a.createdAt || '') ?? 0;
    const bMs = b.createdAtMs ?? Date.parse(b.createdAt || '') ?? 0;
    return bMs - aMs;
  });
}

export function filterLawyerDeskQueue(
  items: LetterVerificationRequest[],
  filter: 'all' | LetterVerificationStatus
): LetterVerificationRequest[] {
  const sorted = sortLawyerDeskQueue(items);
  if (filter === 'all') {
    return sorted;
  }
  return sorted.filter((item) => item.status === filter);
}

export function filterRequestsForOwner(
  items: LetterVerificationRequest[],
  ownerUid: string
): LetterVerificationRequest[] {
  if (!ownerUid) return [];
  return sortLetterVerificationsForUser(
    items.filter((item) => item.ownerId === ownerUid)
  );
}
