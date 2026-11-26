import type { FaqItem } from '../types/legal';

export const FAQ_CATEGORIES: readonly FaqItem['category'][] = [
  'Employment & Contracts',
  'Wages & Overtime',
  'Leave & Holidays',
  'Maternity & Welfare',
  'Termination & Gratuity',
  'Workplace Safety',
] as const;

export const FAQ_FIELD_LIMITS = {
  questionEn: { min: 5, max: 400 },
  questionBn: { min: 2, max: 400 },
  answerEn: { min: 10, max: 3000 },
  answerBn: { min: 5, max: 3000 },
  legalReference: { min: 3, max: 240 },
} as const;

export interface FaqMutationInput {
  category: FaqItem['category'];
  questionEn: string;
  questionBn: string;
  answerEn: string;
  answerBn: string;
  legalReference: string;
  published: boolean;
}

export interface ValidatedFaqPayload {
  category: FaqItem['category'];
  questionEn: string;
  questionBn: string;
  answerEn: string;
  answerBn: string;
  legalReference: string;
  published: boolean;
  isDemo: false;
}

export function validateFaqInput(
  input: Partial<FaqMutationInput>
): { valid: true; data: ValidatedFaqPayload } | { valid: false; error: string } {
  const category = input.category;
  if (!category || !FAQ_CATEGORIES.includes(category)) {
    return { valid: false, error: 'Please select a valid FAQ category.' };
  }

  const questionEn = typeof input.questionEn === 'string' ? input.questionEn.trim() : '';
  const questionBn = typeof input.questionBn === 'string' ? input.questionBn.trim() : '';
  const answerEn = typeof input.answerEn === 'string' ? input.answerEn.trim() : '';
  const answerBn = typeof input.answerBn === 'string' ? input.answerBn.trim() : '';
  const legalReference =
    typeof input.legalReference === 'string' ? input.legalReference.trim() : '';

  if (
    questionEn.length < FAQ_FIELD_LIMITS.questionEn.min ||
    questionEn.length > FAQ_FIELD_LIMITS.questionEn.max
  ) {
    return {
      valid: false,
      error: `Question (English) must be between ${FAQ_FIELD_LIMITS.questionEn.min} and ${FAQ_FIELD_LIMITS.questionEn.max} characters.`,
    };
  }

  if (
    questionBn.length < FAQ_FIELD_LIMITS.questionBn.min ||
    questionBn.length > FAQ_FIELD_LIMITS.questionBn.max
  ) {
    return {
      valid: false,
      error: `Question (Bangla) is required and must be between ${FAQ_FIELD_LIMITS.questionBn.min} and ${FAQ_FIELD_LIMITS.questionBn.max} characters.`,
    };
  }

  if (
    answerEn.length < FAQ_FIELD_LIMITS.answerEn.min ||
    answerEn.length > FAQ_FIELD_LIMITS.answerEn.max
  ) {
    return {
      valid: false,
      error: `Answer (English) must be between ${FAQ_FIELD_LIMITS.answerEn.min} and ${FAQ_FIELD_LIMITS.answerEn.max} characters.`,
    };
  }

  if (
    answerBn.length < FAQ_FIELD_LIMITS.answerBn.min ||
    answerBn.length > FAQ_FIELD_LIMITS.answerBn.max
  ) {
    return {
      valid: false,
      error: `Answer (Bangla) is required and must be between ${FAQ_FIELD_LIMITS.answerBn.min} and ${FAQ_FIELD_LIMITS.answerBn.max} characters.`,
    };
  }

  if (
    legalReference.length < FAQ_FIELD_LIMITS.legalReference.min ||
    legalReference.length > FAQ_FIELD_LIMITS.legalReference.max
  ) {
    return {
      valid: false,
      error: `Legal Reference must be between ${FAQ_FIELD_LIMITS.legalReference.min} and ${FAQ_FIELD_LIMITS.legalReference.max} characters.`,
    };
  }

  if (typeof input.published !== 'boolean') {
    return {
      valid: false,
      error: 'Published status must be explicitly selected (published or draft).',
    };
  }

  return {
    valid: true,
    data: {
      category,
      questionEn,
      questionBn,
      answerEn,
      answerBn,
      legalReference,
      published: input.published,
      isDemo: false,
    },
  };
}

export function filterPublicFaqs(faqs: FaqItem[]): FaqItem[] {
  return faqs.filter((item) => item.published === true);
}
