import test from 'node:test';
import assert from 'node:assert/strict';
import { DEMO_CHAPTERS, DEMO_FAQS } from '../data/demoData';
import {
  canAccessPage,
  filterFaqs,
  getDefaultExpandedFaqId,
  highlightTextSegments,
  resolveFaqViewState,
  resolveLabourActViewState,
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

test('canAccessPage allows public routes for everyone, protected assistant/profile for signed-in users, and admin only for admins', () => {
  assert.equal(canAccessPage('user', 'landing', false), true);
  assert.equal(canAccessPage('user', 'complaint-letter', false), true);
  assert.equal(canAccessPage('user', 'faq', false), true);
  assert.equal(canAccessPage('user', 'act', false), true);
  assert.equal(canAccessPage('user', 'assistant', false), false);
  assert.equal(canAccessPage('user', 'profile', false), false);
  assert.equal(canAccessPage('user', 'admin', false), false);

  assert.equal(canAccessPage('user', 'assistant', true), true);
  assert.equal(canAccessPage('user', 'profile', true), true);
  assert.equal(canAccessPage('user', 'lawyer-desk', true), false);
  assert.equal(canAccessPage('user', 'admin', true), false);

  assert.equal(canAccessPage('lawyer', 'lawyer-desk', false), false);
  assert.equal(canAccessPage('lawyer', 'lawyer-desk', true), true);
  assert.equal(canAccessPage('lawyer', 'admin', true), false);

  assert.equal(canAccessPage('admin', 'assistant', true), true);
  assert.equal(canAccessPage('admin', 'profile', true), true);
  assert.equal(canAccessPage('admin', 'lawyer-desk', true), true);
  assert.equal(canAccessPage('admin', 'admin', true), true);
});

test('resolveLabourActViewState keeps demo chapters until authentic published sections exist', () => {
  const demoOnly = resolveLabourActViewState({
    firestoreChapters: [
      {
        ...DEMO_CHAPTERS[0],
        sections: DEMO_CHAPTERS[0].sections.map((s) => ({
          ...s,
          isDemo: true,
          status: 'demonstration',
        })),
      },
    ],
    demoChapters: DEMO_CHAPTERS,
  });
  assert.equal(demoOnly.usingAuthenticContent, false);
  assert.equal(demoOnly.publishedSectionCount, 0);
  assert.deepEqual(demoOnly.activeChapters, DEMO_CHAPTERS);

  const unpublishedAuthentic = resolveLabourActViewState({
    firestoreChapters: [
      {
        id: 'ch-auth',
        actName: 'Bangladesh Labour Act, 2006',
        chapterNumber: 'Chapter IX',
        titleEn: 'Working Hours',
        titleBn: 'কর্মঘণ্টা',
        summaryEn: 'Working hours',
        summaryBn: 'কর্মঘণ্টা',
        isDemo: false,
        sections: [
          {
            id: 'sec-draft-1',
            chapterId: 'ch-auth',
            actName: 'Bangladesh Labour Act, 2006',
            sectionNumber: 'Section 108',
            titleEn: 'Overtime',
            titleBn: 'ওভারটাইম',
            bodyEn: 'Verified draft text pending publication.',
            bodyBn: '',
            keywords: ['overtime'],
            verificationStatus: 'Verified',
            status: 'draft',
            isDemo: false,
          },
        ],
      },
    ],
    demoChapters: DEMO_CHAPTERS,
  });
  assert.equal(unpublishedAuthentic.usingAuthenticContent, false);

  const publishedAuthentic = resolveLabourActViewState({
    firestoreChapters: [
      {
        id: 'ch-auth',
        actName: 'Bangladesh Labour Act, 2006',
        chapterNumber: 'Chapter IX',
        titleEn: 'Working Hours',
        titleBn: 'কর্মঘণ্টা',
        summaryEn: 'Working hours',
        summaryBn: 'কর্মঘণ্টা',
        isDemo: false,
        sections: [
          {
            id: 'sec-pub-1',
            chapterId: 'ch-auth',
            actName: 'Bangladesh Labour Act, 2006',
            sectionNumber: 'Section 108',
            titleEn: 'Overtime',
            titleBn: 'ওভারটাইম',
            bodyEn: 'Authentic Gazette text on overtime allowance.',
            bodyBn: 'অতিরিক্ত কাজের ভাতা সংক্রান্ত বিধান।',
            contentEnglish: 'Authentic Gazette text on overtime allowance.',
            contentBangla: 'অতিরিক্ত কাজের ভাতা সংক্রান্ত বিধান।',
            keywords: ['overtime'],
            verificationStatus: 'Published',
            status: 'published',
            isDemo: false,
          },
        ],
      },
    ],
    demoChapters: DEMO_CHAPTERS,
  });
  assert.equal(publishedAuthentic.usingAuthenticContent, true);
  assert.equal(publishedAuthentic.publishedSectionCount, 1);
  assert.equal(publishedAuthentic.activeChapters.length, 1);
  assert.equal(publishedAuthentic.activeChapters[0].sections[0].id, 'sec-pub-1');
});
