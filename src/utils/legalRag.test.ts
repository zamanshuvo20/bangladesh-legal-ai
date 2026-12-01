import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectQueryScript,
  expandBilingualLegalQuery,
  normalizeSectionKey,
  rankLegalContextItems,
  type RagCandidateItem,
} from './legalRag';

const SAMPLE_CANDIDATES: RagCandidateItem[] = [
  {
    id: 'demo-108',
    sectionId: 'demo-108',
    actName: 'Bangladesh Labour Act, 2006',
    sectionNumber: 'Section 108',
    chapterLabel: 'Chapter IX: Working Hours and Leave',
    title: 'Extra-Allowance for Overtime',
    textEn:
      'Overtime work beyond daily hours is paid at twice the ordinary basic wage.',
    textBn: 'ওভারটাইমের জন্য দ্বিগুণ হারে অতিরিক্ত ভাতা প্রদেয়।',
    keywords: ['overtime', 'twice', 'basic wage', 'ওভারটাইম'],
    sourceType: 'demonstration_excerpt',
  },
  {
    id: 'verified-123',
    sectionId: 'verified-123',
    sourceDocumentId: 'doc-gazette-2006',
    actName: 'Bangladesh Labour Act, 2006',
    sectionNumber: 'Section 123',
    chapterLabel: 'Chapter X: Wages and Payment',
    title: 'Time of Payment of Wages',
    textEn:
      'The wages of every worker shall be paid before the expiry of the seventh working day.',
    textBn: 'প্রতিষ্ঠানের শ্রমিকের মজুরি সপ্তম কর্মদিবসের মধ্যে পরিশোধ করিতে হইবে।',
    keywords: ['wages', 'payment', 'seventh working day', 'মজুরি'],
    sourceType: 'verified_statute',
    sourcePage: 54,
  },
  {
    id: 'demo-123',
    sectionId: 'demo-123',
    actName: 'Bangladesh Labour Act, 2006',
    sectionNumber: 'Section 123',
    chapterLabel: 'Chapter X: Wages and Payment',
    title: 'Time of Payment of Wages (Demo)',
    textEn: 'Demonstration excerpt on wage payment timeline.',
    textBn: 'নমুনা পাঠ্য: মজুরি পরিশোধ।',
    keywords: ['wages', 'payment'],
    sourceType: 'demonstration_excerpt',
  },
];

test('detectQueryScript identifies English, Bangla, and Banglish inputs', () => {
  assert.equal(detectQueryScript('My employer did not pay overtime'), 'en');
  assert.equal(detectQueryScript('মালিক আমার বেতন দিচ্ছে না'), 'bn');
  assert.equal(detectQueryScript('amar last month er beton dicche na'), 'banglish');
});

test('expandBilingualLegalQuery expands semantically without hardcoded section numbers or substring false positives', () => {
  const expanded = expandBilingualLegalQuery('amar beton dicche na 2 mas dhore');
  assert.equal(expanded.detectedInputScript, 'banglish');
  assert.ok(expanded.searchTokens.includes('wages'));
  assert.ok(expanded.searchTokens.includes('মজুরি'));
  // Must NOT inject hardcoded numeric section numbers like '123'
  assert.equal(expanded.searchTokens.includes('123'), false);
  assert.equal(expanded.isUrgentSafetyQuery, false);

  // 'fired' must NOT falsely match 'fire' as an urgent physical danger
  const firedQuery = expandBilingualLegalQuery('My employer fired me without notice');
  assert.equal(firedQuery.isUrgentSafetyQuery, false);

  // 'not' must NOT falsely trigger 'ot' (overtime)
  const notQuery = expandBilingualLegalQuery('It is not allowed under tax rules');
  assert.equal(notQuery.searchTokens.includes('overtime'), false);

  const urgent = expandBilingualLegalQuery(
    'Factory floor has locked exit and heavy smoke from fire'
  );
  assert.equal(urgent.isUrgentSafetyQuery, true);

  const urgentBn = expandBilingualLegalQuery('কারখানায় আগুন লেগেছে এবং গেট তালাবদ্ধ');
  assert.equal(urgentBn.isUrgentSafetyQuery, true);
});

test('rankLegalContextItems retrieves relevant Banglish matches, prioritizes verified statutes, and returns empty on unsupported queries', () => {
  const result = rankLegalContextItems(
    'amar beton dicche na',
    SAMPLE_CANDIDATES,
    5
  );
  assert.equal(result.hasVerifiedStatutes, true);
  assert.equal(result.ranked[0].id, 'verified-123');
  assert.equal(result.ranked[0].sourceDocumentId, 'doc-gazette-2006');
  assert.equal(result.ranked[0].sourcePage, 54);

  // Unsupported / out-of-scope query must return empty ranked list (no arbitrary fallback!)
  const outOfScope = rankLegalContextItems(
    'What is the corporate income tax slab for cryptocurrency trading in Dhaka?',
    SAMPLE_CANDIDATES,
    5
  );
  assert.equal(outOfScope.ranked.length, 0);
  assert.equal(outOfScope.hasVerifiedStatutes, false);

  // Explicit query for a non-existent section number must not fall back to unrelated sections
  const missingSec = rankLegalContextItems(
    'What does Section 999 of Bangladesh Labour Act say?',
    SAMPLE_CANDIDATES,
    5
  );
  assert.equal(missingSec.ranked.length, 0);
  assert.equal(normalizeSectionKey('ধারা ১২৩ক'), '123ক');
});
