import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectQueryScript,
  expandBilingualLegalQuery,
  rankLegalContextItems,
  type RagCandidateItem,
} from './legalRag';

const SAMPLE_CANDIDATES: RagCandidateItem[] = [
  {
    id: 'demo-108',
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
    sectionNumber: 'Section 123',
    chapterLabel: 'Chapter X: Wages and Payment',
    title: 'Time of Payment of Wages',
    textEn:
      'The wages of every worker shall be paid before the expiry of the seventh working day.',
    textBn: 'প্রতিষ্ঠানের শ্রমিকের মজুরি সপ্তম কর্মদিবসের মধ্যে পরিশোধ করিতে হইবে।',
    keywords: ['wages', 'payment', 'seventh working day', 'মজুরি'],
    sourceType: 'verified_statute',
  },
  {
    id: 'demo-123',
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

test('expandBilingualLegalQuery maps Banglish wage terms and detects urgent safety risks', () => {
  const expanded = expandBilingualLegalQuery('amar beton dicche na 2 mas dhore');
  assert.equal(expanded.detectedInputScript, 'banglish');
  assert.ok(expanded.searchTokens.includes('wages'));
  assert.ok(expanded.searchTokens.includes('123'));
  assert.equal(expanded.isUrgentSafetyQuery, false);

  const urgent = expandBilingualLegalQuery(
    'Factory floor has locked exit and heavy smoke from fire'
  );
  assert.equal(urgent.isUrgentSafetyQuery, true);

  const urgentBn = expandBilingualLegalQuery('কারখানায় আগুন লেগেছে এবং গেট তালাবদ্ধ');
  assert.equal(urgentBn.isUrgentSafetyQuery, true);
});

test('rankLegalContextItems retrieves relevant Banglish matches and prioritizes verified statutes', () => {
  const result = rankLegalContextItems(
    'amar beton dicche na',
    SAMPLE_CANDIDATES,
    5
  );
  assert.equal(result.hasVerifiedStatutes, true);
  assert.equal(result.ranked[0].id, 'verified-123');
});
