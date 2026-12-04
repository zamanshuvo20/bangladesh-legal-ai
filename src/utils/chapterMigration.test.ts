import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateCanonicalChapterSlug,
  parseChapterOrdinalNumber,
  resolveCanonicalChapterMetadata,
  BANGLADESH_LABOUR_ACT_CHAPTERS,
} from './chapterMetadata.ts';
import {
  parseExtractedLegalPages,
  BN_AMENDMENT_SECTION_REGEX,
  isFragmentArtifactTitle,
} from './legalDocumentParser.ts';

test('Regression 1: Unicode-Safe Chapter Slugs never output all dashes', () => {
  assert.equal(generateCanonicalChapterSlug('নবম অধ্যায়'), 'ch-chapter-ix');
  assert.equal(generateCanonicalChapterSlug('নবম অধ্যায় — কর্মঘণ্টা ও ছুটি'), 'ch-chapter-ix');
  assert.equal(generateCanonicalChapterSlug('দশম অধ্যায়'), 'ch-chapter-x');
  assert.equal(generateCanonicalChapterSlug('দশম অধ্যায় — মজুরী ও উহার পরিশোধ'), 'ch-chapter-x');
  assert.equal(generateCanonicalChapterSlug('একাদশ অধ্যায়'), 'ch-chapter-xi');
  assert.equal(generateCanonicalChapterSlug('একাদশ অধ্যায় — মজুরী বোর্ড'), 'ch-chapter-xi');
  assert.equal(generateCanonicalChapterSlug('Chapter IX'), 'ch-chapter-ix');
  assert.equal(generateCanonicalChapterSlug('Chapter X'), 'ch-chapter-x');
  assert.equal(generateCanonicalChapterSlug('Chapter XI'), 'ch-chapter-xi');
  assert.equal(generateCanonicalChapterSlug('অধ্যায় ১০'), 'ch-chapter-x');
  assert.equal(generateCanonicalChapterSlug('10'), 'ch-chapter-x');
  assert.equal(generateCanonicalChapterSlug('Miscellaneous Custom'), 'ch-miscellaneous-custom');

  // Verify none output all dashes
  const testInputs = ['নবম অধ্যায়', 'দশম অধ্যায়', 'একাদশ অধ্যায়', 'দ্বাদশ অধ্যায়'];
  for (const input of testInputs) {
    const slug = generateCanonicalChapterSlug(input);
    assert.equal(/^[a-z0-9-]+$/.test(slug), true, `Slug ${slug} must be clean ascii`);
    assert.equal(/^ch-+$/.test(slug), false, `Slug ${slug} must not be all dashes`);
  }
});

test('Regression 2: Bilingual Chapter Title Mapping matches Bangladesh Labour Act 2006 chapters', () => {
  const ch9 = resolveCanonicalChapterMetadata({ chapterInput: 'নবম অধ্যায়' });
  assert.equal(ch9.canonicalFound, true);
  assert.equal(ch9.chapterNumber, 'Chapter IX');
  assert.equal(ch9.chapterNumberBn, 'নবম অধ্যায়');
  assert.equal(ch9.slug, 'ch-chapter-ix');
  assert.equal(ch9.chapterTitleEn, 'Chapter IX — Working Hours and Leave');
  assert.equal(ch9.chapterTitleBn, 'নবম অধ্যায় — কর্মঘণ্টা ও ছুটি');

  const ch10 = resolveCanonicalChapterMetadata({ chapterInput: 'দশম অধ্যায় — মজুরী ও উহার পরিশোধ' });
  assert.equal(ch10.canonicalFound, true);
  assert.equal(ch10.chapterNumber, 'Chapter X');
  assert.equal(ch10.slug, 'ch-chapter-x');
  assert.equal(ch10.chapterTitleEn, 'Chapter X — Wages and Payment Thereof');
  assert.equal(ch10.chapterTitleBn, 'দশম অধ্যায় — মজুরী ও উহার পরিশোধ');

  const ch11 = resolveCanonicalChapterMetadata({ chapterInput: 'একাদশ অধ্যায়' });
  assert.equal(ch11.canonicalFound, true);
  assert.equal(ch11.chapterNumber, 'Chapter XI');
  assert.equal(ch11.slug, 'ch-chapter-xi');
  assert.equal(ch11.chapterTitleEn, 'Chapter XI — Wages Board');
  assert.equal(ch11.chapterTitleBn, 'একাদশ অধ্যায় — মজুরী বোর্ড');

  // Inference from statutory section number when chapter label is missing/unhelpful
  const fromSec118 = resolveCanonicalChapterMetadata({ sectionNumber: 118 });
  assert.equal(fromSec118.chapterNumber, 'Chapter IX');

  const fromSec123 = resolveCanonicalChapterMetadata({ sectionNumber: 'ধারা ১২৩' });
  assert.equal(fromSec123.chapterNumber, 'Chapter X');

  const fromSec138 = resolveCanonicalChapterMetadata({ sectionNumber: 'ধারা ১৩৮' });
  assert.equal(fromSec138.chapterNumber, 'Chapter XI');
});

test('Regression 3: Section 131 Amendment bracket syntax extraction', () => {
  const line = 'মৃত বা নিখোঁজ শ্রমিকের অপরিশোধিত মজুরি পরিশোধ [ ১৩১। (১) এই অধ্যায়ের অন্যান্য বিধান সাপেক্ষে, কোনো শ্রমিককে মজুরি হিসাবে প্রদেয় অর্থ';
  const match = line.match(BN_AMENDMENT_SECTION_REGEX);
  assert.notEqual(match, null);
  assert.equal(match![1].trim(), 'মৃত বা নিখোঁজ শ্রমিকের অপরিশোধিত মজুরি পরিশোধ');
  assert.equal(match![2].trim(), '১৩১');

  const pages = [
    {
      pageNumber: 4,
      text: [
        'দশম অধ্যায়: মজুরী ও উহার পরিশোধ',
        'ধারা ১২৫। (২) (ঞ), (ট) এবং (ঠ) এর অধীন মজুরী হইতে সকল কর্তন সরকার কর্তৃক আরোপিত শর্ত সাপেক্ষে হইবে।',
        'মৃত বা নিখোঁজ শ্রমিকের অপরিশোধিত মজুরি পরিশোধ [ ১৩১। (১) এই অধ্যায়ের অন্যান্য বিধান সাপেক্ষে, কোনো শ্রমিককে মজুরি হিসাবে প্রদেয় সকল অর্থ তাহার মৃত্যুজনিত কারণে পরিশোধ করা না গেলে উত্তরাধিকারীকে প্রদান করা হইবে।',
        '(২) শ্রমিক কল্যাণ ফাউন্ডেশন তহবিলে অর্থ জমা প্রদান করিতে হইবে।',
      ].join('\n'),
    },
  ];

  const parsed = parseExtractedLegalPages(pages, { fallbackTitle: 'বাংলাদেশ শ্রম আইন, ২০০৬' });
  assert.equal(parsed.sections.length, 2);
  assert.equal(parsed.sections[0].sectionNumber, 'ধারা ১২৫');
  assert.equal(parsed.sections[1].sectionNumber, 'ধারা ১৩১');
  assert.equal(parsed.sections[1].sectionTitle, 'মৃত বা নিখোঁজ শ্রমিকের অপরিশোধিত মজুরি পরিশোধ');
  assert.equal(parsed.sections[1].sourcePage, 4);
});

test('Regression 4: Section 126 is extracted as valid section and not lost', () => {
  const pages = [
    {
      pageNumber: 3,
      text: [
        'দশম অধ্যায়: মজুরী ও উহার পরিশোধ',
        'ধারা ১২৫। মজুরী হইতে কর্তনযোগ্য বিষয়াদি।',
        'ধারা ১২৬। কর্তব্যে অনুপস্থিতির জন্য মজুরী কর্তন।—(১) ধারা ১২৫ (২) (খ) এর অধীন কর্মস্থল হইতে অনুপস্থিতির কারণে কোন শ্রমিকের মজুরী হইতে কর্তন কেবল তখনই করা যাইবে যখন তাহার নিয়োগ এর শর্তানুযায়ী কাজ করার কথা।',
        '(২) উক্তরূপ কর্তনের পরিমাণ অনুপস্থিতির সময়ের জন্য প্রদেয় মজুরীর অধিক হইবে না।',
        'ধারা ১২৭। ক্ষতি বা বিনষ্টির জন্য মজুরী কর্তন।—(১) ধারা ১২৫ (২) (গ) এর অধীন কর্তন সংশ্লিষ্ট শ্রমিকের অবহেলা বা গাফিলতির কারণে ঘটিত ক্ষতির অধিক হইবে না।',
      ].join('\n'),
    },
  ];

  const parsed = parseExtractedLegalPages(pages, { fallbackTitle: 'বাংলাদেশ শ্রম আইন, ২০০৬' });
  assert.equal(parsed.sections.length, 3);
  assert.equal(parsed.sections[0].sectionNumber, 'ধারা ১২৫');
  assert.equal(parsed.sections[1].sectionNumber, 'ধারা ১২৬');
  assert.equal(parsed.sections[1].sectionTitle, 'কর্তব্যে অনুপস্থিতির জন্য মজুরী কর্তন।');
  assert.equal(parsed.sections[2].sectionNumber, 'ধারা ১২৭');
});

test('Regression 5: Section 132 across page boundaries avoids creating fragment section', () => {
  const multiPage = [
    {
      pageNumber: 5,
      text: [
        'দশম অধ্যায়: মজুরী ও উহার পরিশোধ',
        'ধারা ১৩২। অপরিশোধিত বা কর্তিত মজুরী আদায়ের দরখাস্ত।—(১) যে ক্ষেত্রে এই আইনের খেলাপ করিয়া মজুরী কর্তন করা হয় সে ক্ষেত্রে শ্রম আদালতে দরখাস্ত পেশ করা যাইবে।',
        '(২) মজুরী কর্তনের তারিখ হইতে বারো মাসের মধ্যে পেশ করিতে হইবে।',
      ].join('\n'),
    },
    {
      pageNumber: 6,
      text: [
        '(গ) মজুরী গ্রহণে অথবা উহার জন্য দরখাস্ত করিতে শ্রমিকের ব্যর্থতা।',
        '(৭) দরখাস্ত বিদ্বেষপ্রসূত হইলে আদালত দরখাস্তকারীকে অনধিক দুইশত টাকা জরিমানা করিতে পারিবে।',
        'ধারা ১৩৩। কোর্ট ফিস ও সমন জারি।—(১) দরখাস্তকারীকে কোন কোর্ট ফিস দিতে হইবে না।',
      ].join('\n'),
    },
  ];

  const parsed = parseExtractedLegalPages(multiPage, { fallbackTitle: 'বাংলাদেশ শ্রম আইন, ২০০৬' });
  // Should produce exactly 2 sections: Section 132 (spanning pages 5 and 6) and Section 133
  assert.equal(parsed.sections.length, 2);
  assert.equal(parsed.sections[0].sectionNumber, 'ধারা ১৩২');
  assert.equal(parsed.sections[0].sourcePage, 5);
  // Verify trailing text from page 6 was stitched into Section 132
  assert.equal(parsed.sections[0].contentBangla.includes('দরখাস্ত বিদ্বেষপ্রসূত হইলে'), true);
  assert.equal(parsed.sections[1].sectionNumber, 'ধারা ১৩৩');
});

test('Regression 6: Fragment title helper blocks particle titles from becoming standalone sections', () => {
  assert.equal(isFragmentArtifactTitle('এর'), true);
  assert.equal(isFragmentArtifactTitle('দ্বারা'), true);
  assert.equal(isFragmentArtifactTitle('অধীন'), true);
  assert.equal(isFragmentArtifactTitle('মজুরী পরিশোধের সময়সীমা'), false);
  assert.equal(isFragmentArtifactTitle('মৃত বা নিখোঁজ শ্রমিকের অপরিশোধিত মজুরি পরিশোধ'), false);
});
