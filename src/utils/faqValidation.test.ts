import test from 'node:test';
import assert from 'node:assert/strict';
import { filterPublicFaqs, validateFaqInput } from './faqValidation';
import { filterFaqs } from './legalSearch';
import type { FaqItem } from '../types/legal';

const VALID_BILINGUAL_INPUT = {
  category: 'Wages & Overtime' as const,
  questionEn: 'When must regular monthly wages be paid to workers?',
  questionBn: 'শ্রমিকদের মাসিক মজুরি কখন পরিশোধ করতে হয়?',
  answerEn:
    'Under Section 123, wages for a wage period must be paid before the expiry of the seventh working day after the last day of that wage period.',
  answerBn:
    'ধারা ১২৩ অনুযায়ী মজুরি-সময়কাল শেষ হওয়ার পরবর্তী সপ্তম কর্মদিবসের মধ্যে মজুরি পরিশোধ করতে হয়।',
  legalReference: 'Bangladesh Labour Act, 2006 · Chapter X, Section 123',
  published: true,
};

test('validateFaqInput accepts complete bilingual FAQ and enforces isDemo: false', () => {
  const result = validateFaqInput(VALID_BILINGUAL_INPUT);
  assert.equal(result.valid, true);
  if (result.valid) {
    assert.equal(result.data.isDemo, false);
    assert.equal(result.data.published, true);
    assert.equal(result.data.questionBn, VALID_BILINGUAL_INPUT.questionBn);
    assert.equal(result.data.answerBn, VALID_BILINGUAL_INPUT.answerBn);
  }
});

test('validateFaqInput accepts unpublished draft when published is false', () => {
  const result = validateFaqInput({
    ...VALID_BILINGUAL_INPUT,
    published: false,
  });
  assert.equal(result.valid, true);
  if (result.valid) {
    assert.equal(result.data.published, false);
    assert.equal(result.data.isDemo, false);
  }
});

test('validateFaqInput rejects missing or empty Bangla question and Bangla answer', () => {
  const missingBnQuestion = validateFaqInput({
    ...VALID_BILINGUAL_INPUT,
    questionBn: '   ',
  });
  assert.equal(missingBnQuestion.valid, false);
  if (!missingBnQuestion.valid) {
    assert.match(missingBnQuestion.error, /Question \(Bangla\)/);
  }

  const missingBnAnswer = validateFaqInput({
    ...VALID_BILINGUAL_INPUT,
    answerBn: '',
  });
  assert.equal(missingBnAnswer.valid, false);
  if (!missingBnAnswer.valid) {
    assert.match(missingBnAnswer.error, /Answer \(Bangla\)/);
  }
});

test('validateFaqInput rejects incomplete English fields, missing reference, or invalid category', () => {
  assert.equal(
    validateFaqInput({ ...VALID_BILINGUAL_INPUT, questionEn: 'Hi' }).valid,
    false
  );
  assert.equal(
    validateFaqInput({ ...VALID_BILINGUAL_INPUT, answerEn: 'Short' }).valid,
    false
  );
  assert.equal(
    validateFaqInput({ ...VALID_BILINGUAL_INPUT, legalReference: 'S' }).valid,
    false
  );
  assert.equal(
    validateFaqInput({
      ...VALID_BILINGUAL_INPUT,
      category: 'Invalid Category' as FaqItem['category'],
    }).valid,
    false
  );
});

test('published vs unpublished filtering excludes drafts from public FAQ Library and supports EN/BN search', () => {
  const publishedFaq: FaqItem = {
    id: 'prod-1',
    ...VALID_BILINGUAL_INPUT,
    updatedAt: '2026-11-26',
    isDemo: false,
  };
  const draftFaq: FaqItem = {
    id: 'prod-2',
    ...VALID_BILINGUAL_INPUT,
    questionEn: 'Unpublished draft termination policy question',
    questionBn: 'অপ্রকাশিত খসড়া চাকরি অবসান প্রশ্ন',
    published: false,
    updatedAt: '2026-11-26',
    isDemo: false,
  };

  const publicOnly = filterPublicFaqs([publishedFaq, draftFaq]);
  assert.equal(publicOnly.length, 1);
  assert.equal(publicOnly[0].id, 'prod-1');

  assert.equal(filterFaqs(publicOnly, 'seventh working day', 'All', 'en').length, 1);
  assert.equal(filterFaqs(publicOnly, 'সপ্তম কর্মদিবসের', 'All', 'bn').length, 1);
  assert.equal(filterFaqs(publicOnly, 'অপ্রকাশিত', 'All', 'bn').length, 0);
});
