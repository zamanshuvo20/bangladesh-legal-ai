import test from 'node:test';
import assert from 'node:assert/strict';
import { DEMO_CHAPTERS, DEMO_FAQS, DEMO_LAWYER_REVIEWS } from '../data/demoData';
import {
  canAccessPage,
  computeReviewStats,
  filterFaqs,
  getDefaultExpandedFaqId,
  highlightTextSegments,
  resolveFaqViewState,
  searchActSections,
} from './legalSearch';

test('filterFaqs filters by category and English/Bangla keywords', () => {
  const all = filterFaqs(DEMO_FAQS, '', 'All', 'en');
  assert.equal(all.length, DEMO_FAQS.length);

  const wageFaqs = filterFaqs(DEMO_FAQS, 'overtime', 'Wages & Overtime', 'en');
  assert.equal(wageFaqs.length, 1);
  assert.equal(wageFaqs[0].id, 'faq-02');

  const banglaQuery = filterFaqs(DEMO_FAQS, 'প্রসূতি', 'All', 'bn');
  assert.equal(banglaQuery.length, 1);
  assert.equal(banglaQuery[0].id, 'faq-04');
});

test('resolveFaqViewState enforces loading, empty, error, firestore, and explicit demo modes without mixing data', () => {
  const prodFaq = {
    ...DEMO_FAQS[0],
    id: 'prod-faq-100',
    isDemo: false,
    published: true,
  };

  const loadingState = resolveFaqViewState({
    status: 'loading',
    firestoreFaqs: [],
    demoFaqs: DEMO_FAQS,
    demoModeEnabled: false,
  });
  assert.equal(loadingState.effectiveStatus, 'loading');
  assert.equal(loadingState.activeFaqs.length, 0);

  const emptyState = resolveFaqViewState({
    status: 'empty',
    firestoreFaqs: [],
    demoFaqs: DEMO_FAQS,
    demoModeEnabled: false,
  });
  assert.equal(emptyState.effectiveStatus, 'empty');
  assert.equal(emptyState.activeFaqs.length, 0);
  assert.equal(emptyState.isDemoMode, false);

  const errorState = resolveFaqViewState({
    status: 'error',
    firestoreFaqs: [],
    demoFaqs: DEMO_FAQS,
    demoModeEnabled: false,
  });
  assert.equal(errorState.effectiveStatus, 'error');
  assert.equal(errorState.activeFaqs.length, 0);

  const firestoreState = resolveFaqViewState({
    status: 'firestore',
    firestoreFaqs: [prodFaq],
    demoFaqs: DEMO_FAQS,
    demoModeEnabled: false,
  });
  assert.equal(firestoreState.effectiveStatus, 'firestore');
  assert.deepEqual(firestoreState.activeFaqs, [prodFaq]);
  assert.equal(firestoreState.activeFaqs.some((f) => f.isDemo), false);

  const explicitDemoState = resolveFaqViewState({
    status: 'empty',
    firestoreFaqs: [prodFaq],
    demoFaqs: DEMO_FAQS,
    demoModeEnabled: true,
  });
  assert.equal(explicitDemoState.effectiveStatus, 'demo');
  assert.equal(explicitDemoState.isDemoMode, true);
  assert.deepEqual(explicitDemoState.activeFaqs, DEMO_FAQS);
  assert.equal(
    explicitDemoState.activeFaqs.some((f) => f.id === 'prod-faq-100'),
    false
  );
});

test('getDefaultExpandedFaqId selects first FAQ dynamically instead of hardcoding faq-01', () => {
  assert.equal(getDefaultExpandedFaqId([]), null);
  assert.equal(
    getDefaultExpandedFaqId([{ ...DEMO_FAQS[1], id: 'custom-firestore-id' }]),
    'custom-firestore-id'
  );
});

test('searchActSections matches statutory keywords across English and Bangla', () => {
  const hits = searchActSections(DEMO_CHAPTERS, 'overtime');
  assert.ok(hits.some((h) => h.section.id === 'sec-108'));

  const banglaHits = searchActSections(DEMO_CHAPTERS, 'মজুরি');
  assert.ok(banglaHits.some((h) => h.section.id === 'sec-123'));
});

test('highlightTextSegments splits text safely with case-insensitive matches', () => {
  const segments = highlightTextSegments(
    'Overtime rate is twice basic wage. OVERTIME applies daily.',
    'overtime'
  );
  const highlighted = segments.filter((s) => s.highlighted).map((s) => s.text);
  assert.deepEqual(highlighted, ['Overtime', 'OVERTIME']);
  assert.equal(
    segments.map((s) => s.text).join(''),
    'Overtime rate is twice basic wage. OVERTIME applies daily.'
  );
});

test('computeReviewStats counts pending, validated, and flagged accurately', () => {
  const stats = computeReviewStats(DEMO_LAWYER_REVIEWS);
  assert.equal(stats.total, 4);
  assert.equal(stats.pending, 2);
  assert.equal(stats.validated, 1);
  assert.equal(stats.flagged, 1);
});

test('canAccessPage enforces Worker, Legal Professional, and Admin roles', () => {
  assert.equal(canAccessPage('worker', 'faq'), true);
  assert.equal(canAccessPage('worker', 'act'), true);
  assert.equal(canAccessPage('worker', 'assistant'), false);
  assert.equal(canAccessPage('worker', 'lawyer'), false);
  assert.equal(canAccessPage('worker', 'admin'), false);

  assert.equal(canAccessPage('legal_professional', 'assistant'), true);
  assert.equal(canAccessPage('legal_professional', 'lawyer'), true);
  assert.equal(canAccessPage('legal_professional', 'admin'), false);

  assert.equal(canAccessPage('admin', 'admin'), true);
  assert.equal(canAccessPage('admin', 'lawyer'), true);
});
