import test from 'node:test';
import assert from 'node:assert/strict';
import type { LetterVerificationRequest } from '../types/legal';
import { resolveEffectiveUserRole } from './adminAuth';
import {
  buildVerificationTitle,
  canAccessLawyerDesk,
  filterLawyerDeskQueue,
  filterRequestsForOwner,
  normalizeStoredUserRole,
  sortLawyerDeskQueue,
  validateLawyerReviewInput,
  validateLetterVerificationInput,
} from './lawyerDesk';

test('resolveEffectiveUserRole grants lawyer only when emailVerified is true and storedRole is lawyer', () => {
  assert.equal(
    resolveEffectiveUserRole({
      email: 'advocate@example.com',
      emailVerified: false,
      storedRole: 'lawyer',
    }),
    'user'
  );
  assert.equal(
    resolveEffectiveUserRole({
      email: 'advocate@example.com',
      emailVerified: true,
      storedRole: 'lawyer',
    }),
    'lawyer'
  );
  assert.equal(
    resolveEffectiveUserRole({
      email: 'worker@example.com',
      emailVerified: true,
      storedRole: 'user',
    }),
    'user'
  );
  assert.equal(
    resolveEffectiveUserRole({
      email: 'ss6170025@gmail.com',
      emailVerified: true,
      storedRole: 'lawyer',
    }),
    'admin'
  );
});

test('normalizeStoredUserRole and canAccessLawyerDesk enforce role and email verification', () => {
  assert.equal(normalizeStoredUserRole('lawyer'), 'lawyer');
  assert.equal(normalizeStoredUserRole('admin'), 'admin');
  assert.equal(normalizeStoredUserRole('worker'), 'user');

  assert.equal(
    canAccessLawyerDesk({ isAuthenticated: false, emailVerified: true, role: 'lawyer' }),
    false
  );
  assert.equal(
    canAccessLawyerDesk({ isAuthenticated: true, emailVerified: false, role: 'lawyer' }),
    false
  );
  assert.equal(
    canAccessLawyerDesk({ isAuthenticated: true, emailVerified: true, role: 'user' }),
    false
  );
  assert.equal(
    canAccessLawyerDesk({ isAuthenticated: true, emailVerified: true, role: 'lawyer' }),
    true
  );
  assert.equal(
    canAccessLawyerDesk({ isAuthenticated: true, emailVerified: true, role: 'admin' }),
    true
  );
});

test('validateLetterVerificationInput trims fields, omits blanks, and enforces length bounds', () => {
  const shortRes = validateLetterVerificationInput({
    complaintType: 'Unpaid Salary',
    outputLanguage: 'en',
    originalLetter: 'Too short',
  });
  assert.equal(shortRes.valid, false);

  const okRes = validateLetterVerificationInput({
    complaintType: '  Unpaid Salary  ',
    outputLanguage: 'en',
    originalLetter: '  To HR Manager,\nI am submitting this formal complaint regarding two months of unpaid wages.  ',
    requesterName: '   ',
    workplaceName: '  Apex Garments Ltd.  ',
    designation: ' Sewing Operator ',
  });
  assert.equal(okRes.valid, true);
  assert.ok(okRes.sanitized);
  assert.equal(okRes.sanitized.title, 'Unpaid Salary — Apex Garments Ltd.');
  assert.equal(okRes.sanitized.requesterName, undefined);
  assert.equal(okRes.sanitized.workplaceName, 'Apex Garments Ltd.');
  assert.equal(okRes.sanitized.designation, 'Sewing Operator');
});

test('buildVerificationTitle creates sensible English and Bangla fallback titles', () => {
  assert.equal(
    buildVerificationTitle({ complaintType: 'Overtime', workplaceName: '', outputLanguage: 'en' }),
    'Overtime'
  );
  assert.equal(
    buildVerificationTitle({ complaintType: '', workplaceName: 'ABC Textiles', outputLanguage: 'bn' }),
    'অভিযোগপত্র — ABC Textiles'
  );
});

test('validateLawyerReviewInput validates edited letter and optional review comments', () => {
  const emptyLetter = validateLawyerReviewInput({
    verifiedLetter: '   short   ',
    reviewComments: 'Looks okay',
  });
  assert.equal(emptyLetter.valid, false);

  const validNoComment = validateLawyerReviewInput({
    verifiedLetter: 'Dear HR Manager,\nThis is the lawyer-reviewed formal complaint letter for immediate resolution.',
    reviewComments: '   ',
  });
  assert.equal(validNoComment.valid, true);
  assert.equal(validNoComment.sanitized?.reviewComments, undefined);

  const validWithComment = validateLawyerReviewInput({
    verifiedLetter: 'Dear HR Manager,\nThis is the lawyer-reviewed formal complaint letter for immediate resolution.',
    reviewComments: 'Added explicit wage payment timeline under standard practice.',
  });
  assert.equal(validWithComment.valid, true);
  assert.equal(
    validWithComment.sanitized?.reviewComments,
    'Added explicit wage payment timeline under standard practice.'
  );
});

test('sortLawyerDeskQueue prioritizes Pending before Verified newest-first and filterRequestsForOwner isolates user requests', () => {
  const sample: LetterVerificationRequest[] = [
    {
      id: 'req-1',
      ownerId: 'user-a',
      title: 'Verified Older',
      complaintType: 'Overtime',
      outputLanguage: 'en',
      originalLetter: 'Original letter text longer than twenty chars.',
      verifiedLetter: 'Verified letter text longer than twenty chars.',
      status: 'Verified',
      createdAt: '2026-12-01',
      updatedAt: '2026-12-02',
      createdAtMs: 1000,
    },
    {
      id: 'req-2',
      ownerId: 'user-b',
      title: 'Pending Older',
      complaintType: 'Leave',
      outputLanguage: 'en',
      originalLetter: 'Original letter text longer than twenty chars.',
      status: 'Pending',
      createdAt: '2026-12-01',
      updatedAt: '2026-12-01',
      createdAtMs: 2000,
    },
    {
      id: 'req-3',
      ownerId: 'user-a',
      title: 'Pending Newer',
      complaintType: 'Unpaid Salary',
      outputLanguage: 'bn',
      originalLetter: 'Original letter text longer than twenty chars.',
      status: 'Pending',
      createdAt: '2026-12-03',
      updatedAt: '2026-12-03',
      createdAtMs: 3000,
    },
  ];

  const sortedQueue = sortLawyerDeskQueue(sample);
  assert.deepEqual(
    sortedQueue.map((item) => item.id),
    ['req-3', 'req-2', 'req-1']
  );

  const pendingOnly = filterLawyerDeskQueue(sample, 'Pending');
  assert.deepEqual(
    pendingOnly.map((item) => item.id),
    ['req-3', 'req-2']
  );

  const ownerA = filterRequestsForOwner(sample, 'user-a');
  assert.deepEqual(
    ownerA.map((item) => item.id),
    ['req-3', 'req-1']
  );
});
