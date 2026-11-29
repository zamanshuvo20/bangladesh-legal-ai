import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calibrateOcrPageQuality,
  detectSuspiciousOcrIssues,
  normalizeOcrParagraphText,
  parseBengaliOrAsciiInt,
  recalibratePagesNonDestructive,
} from './ocrCalibration';
import type { ExtractedPdfPage } from '../types/legal';

test('parseBengaliOrAsciiInt parses Bengali and English integers accurately', () => {
  assert.equal(parseBengaliOrAsciiInt('২২'), 22);
  assert.equal(parseBengaliOrAsciiInt('৪৭'), 47);
  assert.equal(parseBengaliOrAsciiInt('১০৮'), 108);
  assert.equal(parseBengaliOrAsciiInt('17'), 17);
  assert.equal(parseBengaliOrAsciiInt('Sob'), null);
});

test('normalizeOcrParagraphText preserves paragraph breaks without rewriting statutory text', () => {
  const input = 'বাংলাদেশ গেজেট\r\n\r\n\r\nধারা ১৭।\nঅতিরিক্ত কাজের জন্য ভাতা।  ';
  const normalized = normalizeOcrParagraphText(input);
  assert.equal(
    normalized,
    'বাংলাদেশ গেজেট\n\nধারা ১৭।\nঅতিরিক্ত কাজের জন্য ভাতা।'
  );
});

test('calibrateOcrPageQuality lowers high raw confidence (88%) when Bengali text has Latin intrusion or malformed glyphs', () => {
  const page1LikeText = [
    'বাংলাদেশ গেজেট — ১০ এপ্রিল ২০২৬',
    'ধারা Sob | অতিরিক্ত কাজের জন্য ভাতা।',
    'শ্্রমিকের মজুরি ও দফা ১7 অনুযায়ী প্রদেয়।',
  ].join('\n');

  const result = calibrateOcrPageQuality({
    text: page1LikeText,
    rawConfidence: 88,
    ocrMode: 'ben_first',
  });

  assert.equal(result.rawConfidence, 88);
  assert.ok(
    result.calibratedConfidence < 75,
    `expected calibrated confidence < 75 despite 88% raw confidence, got ${result.calibratedConfidence}`
  );
  assert.equal(result.uncertain, true);
  assert.ok(
    result.suspiciousFlags.some((f) => f.code === 'suspicious_section_ref')
  );
  assert.ok(
    result.suspiciousFlags.some((f) => f.code === 'mixed_numeral_script')
  );
  assert.ok(
    result.suspiciousFlags.some((f) => f.code === 'latin_in_bangla')
  );
});

test('detectSuspiciousOcrIssues flags Page 42 table serial gaps or corrupted serial rows', () => {
  const tableText = [
    '২২ | সিসা বা ইহার যৌগজনিত বিষক্রিয়া | সিসা ব্যবহারকারী শিল্প',
    '২৩ | পারদ বা ইহার যৌগজনিত বিষক্রিয়া | রাসায়নিক কারখানা',
    '২৫ | আর্সেনিক বা ইহার যৌগজনিত বিষক্রিয়া | চামড়া ও রঞ্জক শিল্প',
  ].join('\n');

  const result = calibrateOcrPageQuality({
    text: tableText,
    rawConfidence: 84,
    ocrMode: 'table_aware',
    tableDetected: true,
    tableRowCount: 3,
  });

  assert.equal(result.uncertain, true);
  assert.ok(
    result.suspiciousFlags.some((f) => f.code === 'table_serial_anomaly')
  );
  assert.ok(result.calibratedConfidence < 75);
});

test('calibrateOcrPageQuality accepts clean Page 9 Bengali statutory text without spurious flags', () => {
  const cleanPage9 = [
    'বাংলাদেশ শ্রম আইন, ২০০৬',
    'ধারা ১৭। শ্রমিকের কর্মঘণ্টা ও সংশোধিত বিধান।',
    'কোনো প্রতিষ্ঠানে নিয়োজিত শ্রমিকের দৈনিক কর্মঘণ্টা ও অতিরিক্ত সময়ের ভাতা নির্ধারিত হারে প্রদেয় হইবে।',
  ].join('\n\n');

  const result = calibrateOcrPageQuality({
    text: cleanPage9,
    rawConfidence: 91,
    ocrMode: 'ben_first',
  });

  assert.equal(result.suspiciousFlags.length, 0);
  assert.equal(result.calibratedConfidence, 91);
  assert.equal(result.uncertain, false);
});

test('detectSuspiciousOcrIssues flags word-level low confidence even when page mean is high', () => {
  const flags = detectSuspiciousOcrIssues({
    text: 'বাংলাদেশ শ্রম আইন সংশোধন অধ্যাদেশ ২০২৬ অনুযায়ী প্রযোজ্য হইবে।',
    words: [
      { text: 'বাংলাদেশ', confidence: 98 },
      { text: 'শ্রম', confidence: 97 },
      { text: 'আইন', confidence: 52 },
      { text: 'সংশোধন', confidence: 48 },
      { text: 'অধ্যাদেশ', confidence: 61 },
      { text: '২০২৬', confidence: 95 },
    ],
  });

  assert.ok(flags.some((f) => f.code === 'low_word_confidence' && f.severity === 'high'));
});

test('detectSuspiciousOcrIssues flags tables where column 0 serials degrade to zero or non-numeric glyphs', () => {
  const flags = detectSuspiciousOcrIssues({
    text: [
      'ক্রমিক নং | পেশাগত রোগের নাম | কাজের প্রকৃতি',
      '২ | সীসা বিষক্রিয়া | ব্যাটারি নির্মাণ',
      '০ | পারদজনিত বিষক্রিয়া | রাসায়নিক কারখানা',
      'রে | আর্সেনিকজনিত রোগ | কীটনাশক উৎপাদন',
      '০ | ফসফরাস বিষক্রিয়া | সার কারখানা',
    ].join('\n'),
    tableDetected: true,
    ocrMode: 'table_aware',
  });

  assert.ok(flags.some((f) => f.code === 'table_serial_anomaly'));
});

test('harmless Bengali Gazette formatting (traditional ত্, valid English citation, 1 isolated matra space, conjunct scores 58-68) does not collapse 87% page to 22%', () => {
  const realisticPage1 = [
    'বাংলাদেশ শ্রম আইন, ২০০৬',
    '১। সংক্ষিপ্ত শিরোনাম ও প্রবর্তন।—(১) এই আইন বাংলাদেশ শ্রম আইন, ২০০৬ নামে অভিহিত হইবে।',
    'অর্থাত্ কোনো শ্রমিককে আইন XXIII of 2006 অনুযায়ী অধিকার প্রদান করা হইবে।',
    'শ্রমিকের সুরক্ষা ও কল্যাণ নিশ্চিতকরণে বিধি ি সমূহ প্রযোজ্য হইবে।',
  ].join('\n');

  const words = [
    { text: 'বাংলাদেশ', confidence: 94 },
    { text: 'শ্রম', confidence: 92 },
    { text: 'আইন', confidence: 91 },
    { text: 'সংক্ষিপ্ত', confidence: 63 },
    { text: 'শিরোনাম', confidence: 64 },
    { text: 'প্রবর্তন', confidence: 61 },
    { text: 'শ্রমিকের', confidence: 89 },
    { text: 'অধিকার', confidence: 90 },
    { text: 'নিশ্চিতকরণে', confidence: 66 },
    { text: 'প্রযোজ্য', confidence: 90 },
  ];

  const result = calibrateOcrPageQuality({
    text: realisticPage1,
    rawConfidence: 87,
    ocrMode: 'ben_first',
    words,
    textCoverageRatio: 1.0,
    hasCoverageGap: false,
  });

  // Minor formatting hint stays medium advisory; calibrated score remains >= 75 instead of collapsing to 22%
  assert.ok(
    result.calibratedConfidence >= 78,
    `expected >= 78% for readable 87% Bengali page, got ${result.calibratedConfidence}%`
  );
  assert.equal(result.uncertain, false);
  assert.equal(
    result.suspiciousFlags.some((f) => f.severity === 'high'),
    false
  );
});

test('genuine Bengali OCR corruption (double vowel sign, >= 3 orphan matras, PUA/Bijoy) still triggers high flags and caps < 75%', () => {
  const corruptedText = [
    'ধারা ১০। শ্রমিকের ি অধিকার ও কল্যাণ',
    'দফা ১১। বেতন ে প্রদান সংক্রান্ত বিধানাী',
    'দফা ১২। ছুটি া ও বিশ্রাম ব্যবস্থা \uFFFD',
  ].join('\n');

  const result = calibrateOcrPageQuality({
    text: corruptedText,
    rawConfidence: 90,
    ocrMode: 'ben_first',
  });

  assert.equal(result.uncertain, true);
  assert.ok(result.calibratedConfidence < 75);
  assert.ok(
    result.suspiciousFlags.some(
      (f) => f.code === 'malformed_bangla_glyph' && f.severity === 'high'
    )
  );
  assert.ok(
    result.suspiciousFlags.some(
      (f) => f.code === 'bijoy_or_pua_artifact' && f.severity === 'high'
    )
  );
});

test('recalibratePagesNonDestructive updates scores without altering extracted text or Pending Verification status', () => {
  const originalText =
    'বাংলাদেশ শ্রম আইন, ২০০৬\n১। সংক্ষিপ্ত শিরোনাম ও প্রবর্তন।—(১) এই আইন বাংলাদেশ শ্রম আইন, ২০০৬ নামে অভিহিত হইবে।\nঅর্থাত্ Act XLII of 2006 অনুযায়ী কার্যকর হইবে।';
  const pages: ExtractedPdfPage[] = [
    {
      pageNumber: 1,
      text: 'Bangladesh Labour Act, 2006 (Native Cover)',
      extractionMethod: 'Native PDF Text',
      verificationStatus: 'Pending Verification',
    },
    {
      pageNumber: 2,
      text: originalText,
      extractionMethod: 'OCR',
      rawOcrConfidence: 87,
      ocrConfidence: 22,
      textCoverageRatio: 1.0,
      uncertain: true,
      uncertainReason: 'Stale DPI-blind coverage gap warning',
      verificationStatus: 'Pending Verification',
      originalOcrText: originalText,
    },
  ];

  const res = recalibratePagesNonDestructive(pages);
  assert.equal(res.totalOcrPages, 1);
  assert.equal(res.beforeUncertainCount, 1);
  assert.equal(res.afterUncertainCount, 0);
  assert.equal(res.avgBeforeConfidence, 22);
  assert.equal(res.avgAfterConfidence, 87);
  // Strict safety invariants: original text, extractionMethod, and Pending Verification preserved
  assert.equal(res.pages[1].text, originalText);
  assert.equal(res.pages[1].originalOcrText, originalText);
  assert.equal(res.pages[1].extractionMethod, 'OCR');
  assert.equal(res.pages[1].verificationStatus, 'Pending Verification');
});

