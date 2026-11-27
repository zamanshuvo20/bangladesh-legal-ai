import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calibrateOcrPageQuality,
  detectSuspiciousOcrIssues,
  normalizeOcrParagraphText,
  parseBengaliOrAsciiInt,
} from './ocrCalibration';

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

  assert.ok(flags.some((f) => f.code === 'low_word_confidence'));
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
